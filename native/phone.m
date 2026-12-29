// SPDX-License-Identifier: GPL-2.0-or-later
#import <Foundation/Foundation.h>
#import <AVFoundation/AVFoundation.h>
#include <pjsua-lib/pjsua.h>
#include <pjmedia/tonegen.h>
#include <time.h>
#include <unistd.h>
#include <fcntl.h>
#include <poll.h>
#include <math.h>

#if !PJ_HAS_SSL_SOCK
#error TLS backend required
#endif

static pjsua_acc_id account = PJSUA_INVALID_ID;
static pjsua_call_id current = PJSUA_INVALID_ID;
static BOOL online, ringing, stopped, created;
static BOOL ringEnabled = YES, playing, localEnd;
static BOOL autoAnswer, dnd, muted, held;
static int delaySeconds;
static uint64_t answerAt;
static pjsua_conf_port_id micSlot = 0, holdSlot = PJSUA_INVALID_ID;
static AVAudioPlayer *ringPlayer;
static NSString *domain, *transport;
static FILE *channel;

static void emit(NSDictionary *event) {
    NSData *data = [NSJSONSerialization dataWithJSONObject:event options:0 error:nil];
    fwrite(data.bytes, 1, data.length, channel);
    fputc('\n', channel);
    fflush(channel);
}

static void fail(NSString *reason) { emit(@{@"error":reason}); }

static void cancelAnswer(void) {
    if (answerAt) emit(@{@"stage":@"auto_cancelled"});
    answerAt = 0;
}

// One generator per source for the lifetime of this single-account process.
static pj_status_t addTone(const pjmedia_tone_desc *notes, unsigned count, pjsua_conf_port_id *id) {
    pj_pool_t *pool = pjsua_pool_create("sip-tone", 2048, 2048);
    if (!pool) return PJ_ENOMEM;
    pjmedia_port *port = NULL;
    pj_status_t rc = pjmedia_tonegen_create(pool, 8000, 1, 160, 16, 0, &port);
    if (!rc) rc = pjmedia_tonegen_play(port, count, notes, PJMEDIA_TONEGEN_LOOP);
    if (!rc) rc = pjsua_conf_add_port(pool, port, id);
    if (rc) {
        if (port) pjmedia_port_destroy(port);
        pj_pool_release(pool);
        *id = PJSUA_INVALID_ID;
    }
    return rc;
}

static pj_status_t routeAudio(pjsua_conf_port_id slot) {
    // Remove paths before adding their replacements, including after re-INVITE.
    pj_status_t rc = PJ_SUCCESS;
    if (muted || held) rc = pjsua_conf_disconnect(micSlot, slot);
    if (!rc && held) rc = pjsua_conf_disconnect(slot, 0);
    if (!rc && !held && holdSlot != PJSUA_INVALID_ID) rc = pjsua_conf_disconnect(holdSlot, slot);
    if (!rc && held && holdSlot == PJSUA_INVALID_ID) {
        const pjmedia_tone_desc tune[] = {
            {440,0,400,40,4200,0}, {550,0,400,40,4200,0},
            {660,0,400,40,4200,0}, {550,0,400,40,4200,0}
        };
        rc = addTone(tune, PJ_ARRAY_SIZE(tune), &holdSlot);
    }
    if (!rc && held) rc = pjsua_conf_connect(holdSlot, slot);
    if (!rc && !held) rc = pjsua_conf_connect(slot, 0);
    if (!rc && !held && !muted) rc = pjsua_conf_connect(micSlot, slot);
    return rc;
}

static void changeAudio(BOOL holdChange, BOOL enabled) {
    pjsua_call_info info;
    if (pjsua_call_get_info(current, &info) || info.state != PJSIP_INV_STATE_CONFIRMED ||
        info.media_status != PJSUA_CALL_MEDIA_ACTIVE || info.conf_slot == PJSUA_INVALID_ID ||
        (!holdChange && held)) { fail(@"当前通话无法切换音频"); return; }
    if (holdChange) held = enabled;
    else muted = enabled;
    pj_status_t rc = routeAudio(info.conf_slot);
    if (rc) {
        emit(@{@"stage":holdChange ? @"hold_failed" : @"media_failed", @"pjCode":@(rc)});
        // Never silently restore the microphone on a partial route change.
        pjsua_conf_adjust_rx_level(micSlot, 0);
        fail(@"音频切换失败，已停止通话");
        if (pjsua_call_hangup(current, 0, NULL, NULL)) stopped = YES;
    } else emit(@{@"held":@(held), @"muted":@(muted)});
}

#ifndef DSH_SIP_LOOPBACK_TEST
// Mono PCM WAV, two short pulses followed by silence, independent of SIP audio.
static NSData *ringtone(void) {
    enum { rate = 16000, count = rate * 3, bytes = count * 2 };
    const uint32_t header[] = {
        0x46464952, bytes+36, 0x45564157, 0x20746d66, 16, 0x00010001,
        rate, rate*2, 0x00100002, 0x61746164, bytes
    };
    NSMutableData *data = [NSMutableData dataWithLength:sizeof(header) + bytes];
    memcpy(data.mutableBytes, header, sizeof(header));
    int16_t *samples = (int16_t *)((uint8_t *)data.mutableBytes + sizeof(header));
    for (int i = 0; i < rate * 2 / 5; ++i) {
        double t = (double)i / rate;
        double envelope = fmin(1.0, fmin(t, .4 - t) * 80.0);
        samples[i] = samples[i + rate * 3 / 5] = (int16_t)(6000 * envelope *
            (sin(2*M_PI*440*t) + sin(2*M_PI*480*t)));
    }
    return data;
}
#endif

static void updateRing(void) {
    BOOL wanted = ringing && ringEnabled && !stopped;
    if (wanted == playing) return;
    if (wanted) {
#ifndef DSH_SIP_LOOPBACK_TEST
        ringPlayer = [[AVAudioPlayer alloc] initWithData:ringtone() error:NULL];
        ringPlayer.numberOfLoops = -1;
        if (![ringPlayer play]) {
            ringPlayer = nil;
            emit(@{@"stage":@"ring_failed"});
            return;
        }
#endif
    } else {
        [ringPlayer stop];
        ringPlayer = nil;
    }
    playing = wanted;
    emit(@{@"stage":playing ? @"ring_start" : @"ring_stop"});
}
static pj_str_t str(NSString *value) { return pj_str((char *)value.UTF8String); }
static BOOL matches(id value, NSString *pattern) {
    return [value isKindOfClass:NSString.class] && [value length] <= 512 &&
        [[NSPredicate predicateWithFormat:@"SELF MATCHES %@", pattern] evaluateWithObject:value];
}

static void registration(pjsua_acc_id id_) {
    pjsua_acc_info info;
    if (stopped || pjsua_acc_get_info(id_, &info)) return;
    if (info.status < 200 && !info.reg_last_err) return;
    online = info.status >= 200 && info.status < 300 && !info.reg_last_err && info.expires > 0;
    emit(@{@"registration": online ? @"online" : @"failed", @"code":@(info.status ?: info.reg_last_err)});
}

static void incoming(pjsua_acc_id acc, pjsua_call_id cid, pjsip_rx_data *request) {
    if (dnd || !online || acc != account || current != PJSUA_INVALID_ID || stopped) {
        if (dnd) emit(@{@"stage":@"dnd_rejected"});
        pjsua_call_answer(cid, 486, NULL, NULL);
        return;
    }
    pjsua_call_info info;
    if (pjsua_call_get_info(cid, &info)) return;
    NSString *peer = [[NSString alloc] initWithBytes:info.remote_info.ptr length:info.remote_info.slen encoding:NSUTF8StringEncoding];
    current = cid;
    localEnd = NO;
    ringing = YES;
    if (autoAnswer) answerAt = clock_gettime_nsec_np(CLOCK_MONOTONIC) + (uint64_t)delaySeconds * 1000000000ULL;
    emit(@{@"call":@"incoming", @"peer":peer ?: @""});
    pjsua_call_answer(cid, 180, NULL, NULL);
    if (!answerAt || delaySeconds) updateRing();
}

static void state(pjsua_call_id cid, pjsip_event *event) {
    pjsua_call_info info;
    if (current != cid || pjsua_call_get_info(cid, &info)) return;
    if (info.state == PJSIP_INV_STATE_EARLY && info.role == PJSIP_ROLE_UAC &&
        info.last_status >= 100 && info.last_status < 200) {
        emit(@{@"stage":@"progress", @"code":@(info.last_status)});
    } else if (info.state == PJSIP_INV_STATE_CONFIRMED) {
        cancelAnswer();
        ringing = NO;
        updateRing();
        emit(@{@"call":@"active"});
    } else if (info.state == PJSIP_INV_STATE_DISCONNECTED) {
        cancelAnswer();
        ringing = NO;
        updateRing();
        current = PJSUA_INVALID_ID;
        held = muted = NO;
        pjsua_conf_adjust_rx_level(micSlot, 1);
        emit(@{@"call":@"idle", @"peer":@"", @"held":@NO, @"muted":@NO, @"code":@(info.last_status), @"localEnd":@(localEnd)});
    }
}

static void media(pjsua_call_id cid) {
    pjsua_call_info info;
    if (cid != current || pjsua_call_get_info(cid, &info)) return;
    if (info.media_status == PJSUA_CALL_MEDIA_ERROR) {
        emit(@{@"stage":@"media_failed"});
        return;
    }
    if (info.media_status != PJSUA_CALL_MEDIA_ACTIVE) return;
    pj_status_t status = routeAudio(info.conf_slot);
    if (status) {
        emit(@{@"stage":@"media_failed", @"pjCode":@(status)});
        fail(@"无法打开音频设备，请检查麦克风和扬声器");
        pjsua_call_hangup(cid, 0, NULL, NULL);
    } else emit(@{@"stage":@"media_ready"});
}

static void reject_transfer(pjsua_call_id cid, const pj_str_t *target, pjsip_status_code *code) {
    *code = PJSIP_SC_DECLINE;
}

static BOOL start(NSDictionary *cmd) {
    NSString *server = cmd[@"server"], *user = cmd[@"user"], *auth = cmd[@"auth"], *password = cmd[@"password"];
    NSString *proxy = cmd[@"proxy"] ?: @"";
    if ([cmd[@"ringEnabled"] isKindOfClass:NSNumber.class]) ringEnabled = [cmd[@"ringEnabled"] boolValue];
#ifdef DSH_SIP_LOOPBACK_TEST
    NSString *loopback = @"127\\.0\\.0\\.1(:[0-9]{1,5})?";
    if (!matches(server, loopback) || (![proxy isEqual:@""] && !matches(proxy, loopback))) return NO;
#endif
    transport = cmd[@"transport"];
    domain = cmd[@"domain"];
    NSString *host = @"[A-Za-z0-9.-]{1,253}(:[0-9]{1,5})?";
    if (![proxy isEqual:@""] && !matches(proxy, host)) return NO;
    if (!auth || [auth isEqual:@""]) auth = user;
    if (!matches(server, host) || !matches(domain, host) || !matches(user, @"[A-Za-z0-9_.+*-]{1,128}") ||
        !matches(auth, @"[A-Za-z0-9_.+*@-]{1,160}") || !matches(password, @"[^\\p{Cntrl}]{1,512}") ||
        !matches(transport,@"udp|tcp|tls")) return NO;
    emit(@{@"registration":@"registering"});
    if (pjsua_create()) return NO;
    created = YES;
    pjsua_config cfg;
    pjsua_config_default(&cfg);
    cfg.thread_cnt = 0; // Poll signaling from the command loop, keeping callbacks serialized.
    cfg.max_calls = 1;
    cfg.cb.on_reg_state = registration;
    cfg.cb.on_incoming_call = incoming;
    cfg.cb.on_call_state = state;
    cfg.cb.on_call_media_state = media;
    cfg.cb.on_call_transfer_request = reject_transfer;
    pjsua_logging_config log;
    pjsua_logging_config_default(&log);
    log.console_level = log.level = 0;
    log.msg_logging = PJ_FALSE;
    pjsua_media_config audio;
    pjsua_media_config_default(&audio);
    audio.snd_auto_close_time = 1;
#ifdef DSH_SIP_LOOPBACK_TEST
    audio.no_vad = PJ_TRUE;
#endif
    if (pjsua_init(&cfg, &log, &audio)) return NO;
    pjsua_transport_config net;
    pjsua_transport_config_default(&net);
    net.port = 0;
#ifdef DSH_SIP_LOOPBACK_TEST
    net.bound_addr = net.public_addr = pj_str("127.0.0.1");
#endif
    net.tls_setting.verify_server = PJ_TRUE;
    net.tls_setting.ca_list_file = pj_str("/etc/ssl/cert.pem");
    pjsip_transport_type_e type = [transport isEqual:@"tls"] ? PJSIP_TRANSPORT_TLS :
                                 [transport isEqual:@"tcp"] ? PJSIP_TRANSPORT_TCP : PJSIP_TRANSPORT_UDP;
    pjsua_transport_id tid;
    if (pjsua_transport_create(type, &net, &tid) || pjsua_start()) return NO;
    pjsua_acc_config a;
    pjsua_acc_config_default(&a);
#ifdef DSH_SIP_LOOPBACK_TEST
    if (pjsua_set_null_snd_dev()) return NO;
    const pjmedia_tone_desc testMic = {1000,0,4000,0,6000,0};
    if (addTone(&testMic, 1, &micSlot)) return NO;
    a.rtp_cfg.bound_addr = a.rtp_cfg.public_addr = pj_str("127.0.0.1");
#endif
    a.id = str([NSString stringWithFormat:@"sip:%@@%@", user, domain]);
    a.reg_uri = str([NSString stringWithFormat:@"sip:%@;transport=%@", server, transport]);
    a.transport_id = tid;
    a.reg_retry_interval = 0;
    a.reg_use_proxy = proxy.length ? PJSUA_REG_USE_ACC_PROXY : 0;
    a.proxy_cnt = 1;
    a.proxy[0] = str([NSString stringWithFormat:@"sip:%@;transport=%@;lr",proxy.length ? proxy : server,transport]);
    a.cred_count = 1;
    a.cred_info[0].realm = pj_str("*");
    a.cred_info[0].scheme = pj_str("Digest");
    a.cred_info[0].username = str(auth);
    a.cred_info[0].data_type = PJSIP_CRED_DATA_PLAIN_PASSWD;
    a.cred_info[0].data = str(password);
    return pjsua_acc_add(&a, PJ_TRUE, &account) == PJ_SUCCESS;
}

static BOOL microphone(void) {
#ifndef DSH_SIP_LOOPBACK_TEST
    AVAuthorizationStatus status = [AVCaptureDevice authorizationStatusForMediaType:AVMediaTypeAudio];
    if (status == AVAuthorizationStatusNotDetermined) {
        [AVCaptureDevice requestAccessForMediaType:AVMediaTypeAudio completionHandler:^(BOOL allowed) {}];
        emit(@{@"stage":@"mic_pending"});
        fail(@"请允许麦克风访问，然后再次拨号或接听");
        return NO;
    }
    if (status != AVAuthorizationStatusAuthorized) {
        emit(@{@"stage":@"mic_denied"});
        fail(@"请在系统设置的隐私与安全性中允许麦克风访问");
        return NO;
    }
#endif
    emit(@{@"stage":@"mic_ready"});
    return YES;
}

static void answer(BOOL automatic) {
    if (!ringing || dnd || current == PJSUA_INVALID_ID || stopped) return;
    if (!automatic) cancelAnswer();
    if (!microphone()) {
        if (automatic) emit(@{@"stage":@"auto_cancelled"});
        updateRing();
        return;
    }
    ringing = NO;
    updateRing();
    if (pjsua_call_answer(current,200,NULL,NULL)) {
        ringing = current != PJSUA_INVALID_ID;
        updateRing();
        if (automatic) emit(@{@"stage":@"auto_cancelled"});
        fail(@"接听失败");
    } else if (automatic) emit(@{@"stage":@"auto_answer"});
}

static void setPolicy(NSDictionary *cmd) {
    if ([cmd[@"autoAnswer"] isKindOfClass:NSNumber.class]) autoAnswer = [cmd[@"autoAnswer"] boolValue];
    if ([cmd[@"dnd"] isKindOfClass:NSNumber.class]) dnd = [cmd[@"dnd"] boolValue];
    if ([cmd[@"delaySeconds"] isKindOfClass:NSNumber.class]) delaySeconds = (int)MIN(60,MAX(0,[cmd[@"delaySeconds"] integerValue]));
    if (!autoAnswer || dnd) cancelAnswer();
    if (dnd && ringing && current != PJSUA_INVALID_ID) {
        localEnd = YES;
        ringing = NO;
        updateRing();
        if (pjsua_call_hangup(current,486,NULL,NULL)) {
            localEnd = NO;
            ringing = current != PJSUA_INVALID_ID;
            fail(@"免打扰拒接失败");
        } else emit(@{@"stage":@"dnd_rejected"});
    } else if (ringing) updateRing();
}

static void command(NSDictionary *cmd) {
    NSString *op = cmd[@"op"];
    if ([op isEqual:@"unregister"]) { stopped = YES; return; }
    if ([op isEqual:@"policy"]) {
        setPolicy(cmd);
        emit(@{@"stage":@"policy_applied"});
        return;
    }
    if ([op isEqual:@"ring"] && [cmd[@"enabled"] isKindOfClass:NSNumber.class]) {
        ringEnabled = [cmd[@"enabled"] boolValue];
        updateRing();
        return;
    }
    if ([op isEqual:@"register"] && !created) {
        setPolicy(cmd);
        if (!start(cmd)) {
            emit(@{@"registration":@"failed", @"error":@"SIP 参数无效或本机初始化失败"});
            stopped = YES;
        }
    } else if ([op isEqual:@"call"] && online && current == PJSUA_INVALID_ID && matches(cmd[@"number"],@"[+]?[0-9*#]{1,64}")) {
        if (!microphone()) { emit(@{@"call":@"idle"}); return; }
        NSString *number = [cmd[@"number"] stringByReplacingOccurrencesOfString:@"#" withString:@"%23"];
        pj_str_t uri = str([NSString stringWithFormat:@"sip:%@@%@;transport=%@",number,domain,transport]);
        localEnd = NO;
        pjsua_call_setting settings;
        pjsua_call_setting_default(&settings);
        settings.aud_cnt = 1;
        settings.vid_cnt = 0;
        pj_status_t rc = pjsua_call_make_call(account,&uri,&settings,NULL,NULL,&current);
        if (rc) {
            current = PJSUA_INVALID_ID;
            emit(@{@"stage":@"dial_failed", @"pjCode":@(rc)});
            emit(@{@"call":@"idle", @"error":@"呼叫失败，请检查号码和音频设备"});
        } else emit(@{@"call":@"dialing", @"peer":cmd[@"number"], @"stage":@"invite_started"});
    } else if (current == PJSUA_INVALID_ID) emit(@{@"call":@"idle", @"error":@"当前状态不支持此操作"});
    else if ([op isEqual:@"answer"] && ringing) {
        answer(NO);
    } else if ([op isEqual:@"hangup"]) {
        cancelAnswer();
        localEnd = YES;
        if (pjsua_call_hangup(current,ringing ? 486 : 0,NULL,NULL)) {
            localEnd = NO;
            fail(@"挂断失败");
        } else {
            ringing = NO;
            updateRing();
        }
    } else if ([op isEqual:@"mute"] && [cmd[@"muted"] isKindOfClass:NSNumber.class]) {
        changeAudio(NO, [cmd[@"muted"] boolValue]);
    } else if ([op isEqual:@"hold"] && [cmd[@"held"] isKindOfClass:NSNumber.class]) {
        changeAudio(YES, [cmd[@"held"] boolValue]);
    } else if ([op isEqual:@"dtmf"] && matches(cmd[@"digit"],@"[0-9*#]")) {
        pj_str_t digit = str(cmd[@"digit"]);
        if (pjsua_call_dial_dtmf(current,&digit)) fail(@"无法发送按键音");
    } else fail(@"操作无效");
}

int main(void) {
    @autoreleasepool {
        channel = fdopen(dup(STDOUT_FILENO), "w");
        if (!channel || !freopen("/dev/null", "w", stdout)) return 1;
        signal(SIGPIPE,SIG_IGN);
        struct pollfd input = {STDIN_FILENO, POLLIN, 0};
        NSMutableData *line = [NSMutableData data];
        while (!stopped) @autoreleasepool {
            if (created) pjsua_handle_events(20);
            int ready = poll(&input,1,created ? 0 : -1);
            if (ready < 0 && errno != EINTR) break;
            // Process queued user commands before an expiring automatic answer.
            if (ready == 0 && answerAt && clock_gettime_nsec_np(CLOCK_MONOTONIC) >= answerAt) {
                answerAt = 0;
                if (autoAnswer && online) answer(YES);
                else { emit(@{@"stage":@"auto_cancelled"}); updateRing(); }
            }
            if (ready <= 0) continue;
            char buffer[4096];
            ssize_t n = read(STDIN_FILENO,buffer,sizeof(buffer));
            if (n <= 0) break;
            for (ssize_t i = 0; i < n && !stopped; ++i) {
                if (buffer[i] == '\n') {
                    id cmd = [NSJSONSerialization JSONObjectWithData:line options:0 error:nil];
                    if ([cmd isKindOfClass:NSDictionary.class]) command(cmd);
                    else fail(@"消息格式错误");
                    [line resetBytesInRange:NSMakeRange(0,line.length)];
                    line.length = 0;
                } else if (line.length < 16384) [line appendBytes:&buffer[i] length:1];
                else stopped = YES;
            }
            memset_s(buffer,sizeof(buffer),0,sizeof(buffer));
        }
        stopped = YES;
        cancelAnswer();
        updateRing();
        if (created) pjsua_destroy();
        if (account != PJSUA_INVALID_ID) emit(@{@"registration":@"offline"});
        fclose(channel);
    }
    return 0;
}
