window.__ModuleLoader__.load({
  id: 'dsh-sip',
  factory(require) {
    const { createElement: h, useState, useRef, useEffect, useSyncExternalStore } = require('react');
    const messages = {
      title: ['SIP 软电话', 'SIP phone'], account: ['账号配置', 'Account'], keypad: ['拨号盘', 'Keypad'],
      server: ['SIP Server · 注册服务器', 'SIP Server'], domain: ['Domain · 域名（可选）', 'Domain (optional)'],
      proxy: ['SIP Proxy · 代理服务器（可选）', 'SIP Proxy (optional)'],
      invalid_proxy: ['请填写单个代理主机名或 IPv4 地址，可带端口。', 'Enter one proxy hostname or IPv4 address with an optional port.'],
      auth: ['认证用户名（可选）', 'Auth ID (optional)'], user: ['分机号', 'Extension'],
      disconnected: ['连接中断', 'Disconnected'],
      password: ['密码', 'Password'], transport: ['传输协议', 'Transport'],
      register: ['注册', 'Register'], unregister: ['注销', 'Unregister'],
      offline: ['未注册', 'Offline'], online: ['已注册', 'Online'],
      registering: ['注册中', 'Registering'], failed: ['注册失败', 'Registration failed'],
      incoming: ['来电', 'Incoming call'], dialing: ['呼叫中', 'Dialing'], active: ['通话中', 'In call'],
      number: ['输入号码', 'Enter number'], dial: ['拨打', 'Call'], hangup: ['挂断', 'Hang up'],
      answer: ['接听', 'Answer'], reject: ['拒接', 'Decline'], erase: ['删除一位', 'Backspace'],
      mute: ['静音', 'Mute'], unmute: ['解除静音', 'Unmute'], unknown: ['未知号码', 'Unknown caller'],
      muted: ['已静音', 'Muted'], unmuted: ['已解除静音', 'Unmuted'],
      hold: ['保持', 'Hold'], resume: ['恢复通话', 'Resume'], held: ['保持中', 'On hold'], resumed: ['已恢复通话', 'Resumed'],
      hold_failed: ['切换保持状态失败', 'Could not change hold state'],
      hold_audio: ['麦克风已断开，对方正在听等待音。', 'Microphone disconnected. The caller hears hold music.'],
      muted_audio: ['已静音，对方听不到你的声音。', 'Muted. The caller cannot hear you.'],
      aa: ['自动接听 (AA)', 'Auto-answer (AA)'], dnd_label: ['免打扰 (DND)', 'Do not disturb (DND)'],
      delay: ['延时（秒）', 'Delay (s)'], immediate: ['立即', 'Now'],
      aa_notice: ['开启后，所有来电都会自动接听并打开麦克风，即使你已切换到其他页面。', 'All calls will be answered with your microphone on, even when you switch to another page.'],
      aa_confirm: ['确认开启 AA', 'Enable AA'], cancel: ['取消', 'Cancel'],
      aa_on: ['自动接听已开启', 'Auto-answer enabled'], aa_off: ['自动接听已关闭', 'Auto-answer disabled'],
      aa_background: ['自动接听已开启，后台接听也会打开麦克风。', 'Auto-answer is on. Your mic will also turn on in the background.'],
      dnd_on: ['免打扰已开启', 'Do not disturb enabled'], dnd_off: ['免打扰已关闭', 'Do not disturb disabled'],
      reject_dnd: ['拒接并开启免打扰', 'Decline and enable DND'],
      dnd_notice: ['免打扰已开启，新来电将被自动拒接。', 'Do not disturb is on. New calls will be declined.'],
      dnd_rejected: ['免打扰已拒接来电', 'Call declined by DND'], delay_changed: ['自动接听延时已更新', 'Auto-answer delay changed'],
      invalid_policy: ['请核对来电设置，自动接听和免打扰不能同时开启。', 'Check incoming call settings. AA and DND cannot both be on.'],
      auto_answer: ['自动接听', 'Auto-answer'], auto_cancelled: ['自动接听已取消', 'Auto-answer cancelled'],
      cancel_aa: ['关闭自动接听', 'Turn off AA'], seconds: ['秒', 's'],
      invalid_account: ['请核对服务器、域名和账号。', 'Check the registrar, domain and account.'],
      invalid_number: ['请核对号码。', 'Check the number.'], busy: ['当前线路忙。', 'Line busy.'],
      unavailable: ['无法连接本机通话服务。', 'Local phone service unavailable.'],
      denied: ['本机通话服务拒绝访问，请检查 DSH 本机登录状态和访问权限。', 'Check local DSH sign-in and access permissions.'],
      missing: ['未找到本机通话接口，请刷新 DSH 页面。', 'Phone endpoint missing. Reload DSH.'],
      timeout: ['读取本机通话状态超时。', 'Local phone request timed out.'],
      invalid_action: ['当前状态无法执行此操作。', 'Action unavailable in this state.'],
      engine_failed: ['通话组件异常，请检查本机安装。', 'Check the local calling engine installation.'],
      engine_missing: ['未检测到可执行的通话引擎。请在 Apple Silicon Mac 上进入本插件安装目录，运行 bash native/build.sh，完成后刷新页面。', 'No executable calling engine found. On an Apple Silicon Mac, run bash native/build.sh from the installed plugin directory, then refresh.'],
      ring: ['来电振铃', 'Ringtone'], logs: ['诊断日志', 'Diagnostics'], empty: ['暂无记录', 'No events'],
      copy: ['复制日志', 'Copy log'], copied: ['已复制', 'Copied'], clear: ['清空', 'Clear'],
      select: ['请手动复制已选日志', 'Copy the selected text manually'],
      ring_on: ['振铃已开启', 'Ringtone enabled'], ring_off: ['振铃已关闭', 'Ringtone disabled'],
      ring_start: ['开始振铃', 'Ringtone started'], ring_stop: ['停止振铃', 'Ringtone stopped'],
      ring_failed: ['无法播放铃声', 'Ringtone unavailable'],
      mic_ready: ['麦克风已授权', 'Microphone authorized'], mic_pending: ['等待麦克风授权', 'Microphone permission pending'],
      mic_denied: ['麦克风权限被拒绝', 'Microphone permission denied'],
      invite_started: ['已发起 INVITE', 'INVITE initiated'], progress: ['呼叫进度', 'Call progress'],
      media_ready: ['音频已连接', 'Audio connected'], media_failed: ['音频连接失败', 'Audio connection failed'],
      dial_failed: ['本机发起呼叫失败', 'Local dial failed'], local_error: ['本机操作失败', 'Local action failed'],
      proxy_route: ['使用 SIP Proxy', 'Via SIP Proxy'], direct_route: ['使用注册服务器', 'Via registrar'],
      udp: ['UDP', 'UDP'], tcp: ['TCP', 'TCP'], tls: ['TLS', 'TLS'],
      ended: ['通话结束', 'Call ended'], outbound_failed: ['外呼失败', 'Outbound call failed'],
      unauthorized: ['认证未通过，请核对认证用户名和密码。', 'Check the authentication ID and password.'],
      forbidden: ['请求被拒，请核对分机直拨权限和外呼规则。', 'Check direct dialing permissions and outbound rules.'],
      not_found: ['未找到目标，请核对域名、号码和拨号前缀。', 'Check domain, number and dial prefix.'],
      no_reply: ['请求超时，请检查代理、网络或线路。', 'Request timed out. Check proxy, network or trunk.'],
      unavailable_peer: ['对方暂时不可用。', 'Destination temporarily unavailable.'],
      peer_busy: ['对方忙。', 'Destination busy.'], declined: ['呼叫被拒绝。', 'Call declined.'],
      codec: ['媒体协商失败，请检查编码和媒体加密要求。', 'Check codecs and media encryption.'],
      service_down: ['服务暂不可用，请核对线路和代理。', 'Service unavailable. Check trunk and proxy.'],
      cancelled: ['呼叫已取消。', 'Call cancelled.'],
    };
    const reasons = {401:'unauthorized',407:'unauthorized',403:'forbidden',404:'not_found',484:'not_found',
      408:'no_reply',504:'no_reply',480:'unavailable_peer',486:'peer_busy',600:'peer_busy',487:'cancelled',
      488:'codec',415:'codec',503:'service_down',603:'declined'};
    const css = `
      .dsh-sip{width:100%;height:100%;min-height:0;overflow:auto;font:inherit;font-size:14px;line-height:1.5;
        --line:var(--dsw-alias-border-l1);--text:var(--dsw-alias-label-primary);--sub:var(--dsw-alias-label-secondary);
        --ok:var(--dsw-alias-state-success-primary);--err:var(--dsw-alias-state-error-primary);--accent:var(--dsw-alias-brand-primary);
        --surface:var(--dsw-alias-bg-base);--field:var(--dsw-alias-bg-layer-2);color:var(--text);background:var(--surface)}
      .dsh-sip,.dsh-sip *{box-sizing:border-box}
      .dsh-sip .page{width:min(100%,660px);margin:auto;padding:36px 20px}
      .dsh-sip .heading{padding-bottom:18px;border-bottom:1px solid var(--line);flex-wrap:wrap}
      .dsh-sip .heading strong{font-size:20px;white-space:nowrap}
      .dsh-sip .controls{width:min(100%,400px);margin:32px auto}
      .dsh-sip .tools{display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap;margin-bottom:14px}
      .dsh-sip .tools label{display:flex;align-items:center;gap:6px;font-size:13px;color:var(--text);cursor:pointer}
      .dsh-sip .tools input[type=checkbox]{width:16px;height:16px;accent-color:var(--accent);margin:0}
      .dsh-sip .policy{border-bottom:1px solid var(--line);padding-bottom:12px;gap:10px 12px}
      .dsh-sip .policy label{min-height:30px;flex-wrap:wrap}
      .dsh-sip .policy label select{width:auto;max-width:100%;height:32px;font-size:13px;padding:0 4px}
      .dsh-sip .policy .notice{width:100%;font-size:13px;color:var(--sub)}
      .dsh-sip .policy .notice .row{margin-top:10px}
      .dsh-sip .call-controls{flex-wrap:wrap}.dsh-sip .call-controls .action{flex:1 1 90px;min-height:40px;height:auto;padding:8px 4px}
      .dsh-sip .call-note{font-size:13px;color:var(--sub);text-align:center;overflow-wrap:anywhere}
      .dsh-sip .countdown{font-variant-numeric:tabular-nums;display:flex;gap:10px;align-items:center;justify-content:center;flex-wrap:wrap}
      .dsh-sip .logs{margin-bottom:12px;border-bottom:1px solid var(--line);padding-bottom:10px}
      .dsh-sip .logs textarea{font:12px/1.65 ui-monospace,monospace;color:inherit;background:var(--field);width:100%;padding:8px;border:1px solid var(--line);border-radius:6px;resize:vertical;height:156px}
      .dsh-sip.embedded{height:auto;overflow:visible;background:transparent}
      .dsh-sip.embedded .page{padding:12px 0;margin:0}
      .dsh-sip.embedded .heading{padding:0;border:0}
      .dsh-sip.embedded .heading strong{font-size:15px}
      .dsh-sip.embedded .controls{margin:12px 0;width:min(100%,460px)}
      .dsh-sip .controls .stack{gap:16px}.dsh-sip .controls .keys button{height:48px}
      .dsh-sip .controls input,.dsh-sip .controls select{height:40px;font-size:14px}
      .dsh-sip button,.dsh-sip input,.dsh-sip select{border:1px solid transparent;border-radius:6px;height:34px;padding:0 9px;color:inherit;background:var(--field);font:inherit;min-width:0}
      .dsh-sip input,.dsh-sip select{width:100%;border-color:var(--line);background:var(--dsw-alias-bg-base);color:var(--text)}
      .dsh-sip :focus-visible{outline:2px solid var(--accent);outline-offset:1px}
      .dsh-sip button{cursor:pointer;display:flex;align-items:center;justify-content:center;gap:6px;font-weight:500}
      .dsh-sip button:enabled:hover{border-color:var(--dsw-alias-border-l2);filter:brightness(.94)}
      .dsh-sip button:disabled{opacity:.48;cursor:default}
      .dsh-sip .plain{background:transparent}.dsh-sip .row{display:flex;gap:8px;align-items:center}
      .dsh-sip .stretch{flex:1;min-width:0}.dsh-sip .dot{width:8px;height:8px;flex:none;border-radius:50%;background:var(--dsw-alias-state-idle-primary)}
      .dsh-sip .online{background:var(--ok)}.dsh-sip .failed{background:var(--err)}.dsh-sip .registering{background:var(--dsw-alias-state-warn-primary)}
      .dsh-sip .minor,.dsh-sip label{color:var(--sub);font-size:12px}.dsh-sip label{display:grid;gap:4px;min-width:0}
      .dsh-sip .stack{display:grid;gap:10px;margin-top:12px}.dsh-sip .pair{display:grid;gap:8px;grid-template-columns:1fr 1fr}
      .dsh-sip .keys{display:grid;gap:6px;grid-template-columns:repeat(3,1fr)}.dsh-sip .keys button{font-size:18px;height:38px}
      .dsh-sip .dial{font-size:19px;font-variant-numeric:tabular-nums;height:40px}
      .dsh-sip .action{background:color-mix(in srgb,var(--tone) 14%,var(--surface));border-color:color-mix(in srgb,var(--tone) 40%,transparent);height:38px;font-weight:600}
      .dsh-sip .peer{text-align:center;font-size:20px;overflow-wrap:anywhere}.dsh-sip .error{color:var(--err);overflow-wrap:anywhere;margin-top:8px}
      .dsh-sip progress{width:100%;height:4px;accent-color:var(--accent)}
    `;

    async function request(connection, payload, signal) {
      const reply = await connection.rpc.call('/api', 'dsh-sip.command', payload, signal);
      const result = reply.ok && reply.value;
      if (!result?.registration || !result.call) throw new Error('unavailable');
      return result;
    }

    function IncomingPolicy({ state, send, disabled, t }) {
      const [confirming, setConfirming] = useState(false);
      const { autoAnswer = false, delaySeconds = 3, dnd = false } = state;
      const blocked = disabled || state.autoAnswer === undefined || state.dnd === undefined;
      const policy = update => send({ op:'policy', autoAnswer, delaySeconds, dnd, ...update });
      useEffect(() => { setConfirming(false); }, [autoAnswer, dnd]);
      return h('div', { className:'tools policy' },
        h('label', null, h('input', { type:'checkbox', checked:autoAnswer, disabled:blocked || dnd || confirming,
          onChange:e=>e.target.checked ? setConfirming(true) : policy({autoAnswer:false}) }), t('aa')),
        h('label', null, t('delay'), h('select', { value:delaySeconds, disabled:blocked || dnd,
          onChange:e=>policy({delaySeconds:Number(e.target.value)}) },
          ...Array.from({length:61},(_,n)=>h('option',{key:n,value:n},n ? String(n) : `0 · ${t('immediate')}`)))),
        h('label', null, h('input', { type:'checkbox', checked:dnd, disabled:blocked,
          onChange:e=>policy({autoAnswer:false,dnd:e.target.checked}) }), t('dnd_label')),
        confirming && !autoAnswer && !dnd ? h('div', { className:'notice' },
          h('div', { role:'alert' }, t('aa_notice')),
          h('div', { className:'row' },
            h('button', { type:'button', className:'stretch', onClick:()=>setConfirming(false) }, t('cancel')),
            h('button', { type:'button', className:'stretch action', style:{'--tone':'var(--accent)'}, disabled:blocked,
              onClick:()=>{ setConfirming(false); policy({autoAnswer:true,dnd:false}); } }, t('aa_confirm')))) :
        (autoAnswer || dnd) && h('div', { className:'notice', role:'status' }, t(dnd ? 'dnd_notice' : 'aa_background')));
    }

    function Countdown({ at, onCancel, disabled, t }) {
      const [now, setNow] = useState(Date.now);
      useEffect(() => {
        const timer = setInterval(() => setNow(Date.now()), 250);
        return () => clearInterval(timer);
      }, []);
      const seconds = Math.max(0, Math.ceil((at - now) / 1000));
      return h('div', { className:'countdown' },
        h('span', { role:'timer' }, `${t('auto_answer')} · ${seconds} ${t('seconds')}`),
        h('button', { type:'button', onClick:onCancel, disabled }, t('cancel_aa')));
    }

    function Phone({ locale, connection, embedded = false }) {
      useSyncExternalStore(fn => locale.subscribe(fn), () => locale.getSnapshot());
      const t = locale.bind('dsh-sip');
      const [state, setState] = useState({ registration: 'offline', call: 'idle' });
      const [account, setAccount] = useState({ server: '', proxy: '', domain: '', user: '', auth: '', transport: 'udp' });
      const [number, setNumber] = useState('');
      const [pending, setPending] = useState(false);
      const [failure, setFailure] = useState('');
      const [lost, setLost] = useState('');
      const [elapsed, setElapsed] = useState(0);
      const [showLogs, setShowLogs] = useState(false);
      const [copyStatus, setCopyStatus] = useState('');
      const logField = useRef(null);
      const inflight = useRef(null);
      const { registration, call, muted, held } = state;
      const online = registration === 'online';
      const active = call === 'active';
      const idle = call === 'idle';
      const incoming = call === 'incoming';
      const registering = registration === 'registering';
      const status = lost ? 'disconnected' : idle ? registration : active && held ? 'held' : active && muted ? 'muted' : call;
      const error = lost || failure || state.error;

      // A command supersedes a status read. Never replay a timed-out command.
      async function send(payload) {
        const read = payload.op === 'status';
        if (inflight.current && (read || !inflight.current.read)) return;
        inflight.current?.controller.abort();
        const controller = new AbortController();
        inflight.current = { controller, read };
        const timeout = setTimeout(() => controller.abort(), read ? 4500 : 15000);
        if (!read) { setPending(true); setFailure(''); }
        try {
          const result = await request(connection, payload, controller.signal);
          if (inflight.current?.controller !== controller) return;
          setLost('');
          setState(prev => JSON.stringify(prev) === JSON.stringify(result) ? prev : result);
          if (!read && result.error) setFailure(result.error);
        } catch (err) {
          if (inflight.current?.controller === controller) {
            const status = /HTTP (\d{3})/.exec(err?.message)?.[1];
            setLost(controller.signal.aborted ? 'timeout' : status === '404' ? 'missing' :
              status === '401' || status === '403' ? 'denied' : 'unavailable');
          }
        } finally {
          clearTimeout(timeout);
          if (inflight.current?.controller === controller) {
            inflight.current = null;
            if (!read) setPending(false);
          }
        }
      }
      useEffect(() => () => {
        inflight.current?.controller.abort();
        inflight.current = null;
      }, []);
      useEffect(() => {
        const poll = () => send({ op: 'status' });
        poll();
        const timer = setInterval(poll, !idle || registering ? 600 : online ? (state.autoAnswer ? 400 : 1100) : 8000);
        return () => clearInterval(timer);
      }, [idle, registering, online, state.autoAnswer]);
      useEffect(() => {
        if (incoming) { setFailure(''); setShowLogs(false); }
        if (!active) return;
        const start = Date.now();
        setElapsed(0);
        const timer = setInterval(() => setElapsed(Math.floor((Date.now() - start) / 1000)), 1000);
        return () => clearInterval(timer);
      }, [call]);

      const action = (name, onClick, tone = 'ok', disabled = false) => h('button', {
        type: 'button', className: 'action stretch', style: { '--tone': `var(--${tone})` },
        disabled: pending || disabled, onClick,
      }, t(name));
      const field = (key, placeholder, required = false) => h('label', null, t(key), h('input', {
        name: key, placeholder, required, spellCheck: false, autoComplete: 'off', value: account[key],
        onChange: e => setAccount({ ...account, [key]: e.target.value }),
      }));
      const signIn = () => h('form', { className: 'stack', autoComplete: 'off', onSubmit(e) {
        e.preventDefault();
        const password = e.currentTarget.elements.namedItem('password');
        const user = account.user.trim();
        const server = account.server.trim();
        send({ op: 'register', server, proxy: account.proxy.trim(), user, transport: account.transport, password: password.value,
          auth: account.auth.trim() || user, domain: account.domain.trim() || server.replace(/:\d+$/, '') });
        password.value = '';
      } },
        field('server', 'sip.example.com:5060', true),
        field('proxy', 'proxy.example.com:5070'),
        h('div', { className: 'pair' }, field('domain', account.server.replace(/:\d+$/, '') || 'sip.example.com'),
          h('label', null, t('transport'), h('select', { value: account.transport,
            onChange: e => setAccount({ ...account, transport: e.target.value }) },
          ...['udp','tcp','tls'].map(value => h('option', { key: value, value }, value.toUpperCase()))))),
        h('div', { className: 'pair' }, field('user', '1001', true), field('auth', account.user || '1001')),
        h('label', null, t('password'), h('input', { name: 'password', type: 'password', autoComplete: 'off', required: true })),
        h('button', { type: 'submit', className: 'action', style: { '--tone': 'var(--accent)' }, disabled: pending || lost }, t('register')));

      const dial = () => {
        if (!/^\+?[0-9*#]{1,48}$/.test(number)) return setFailure('invalid_number');
        if (online && idle && !lost) send({ op: 'call', number });
      };
      const keys = () => h('div', { className: 'keys' }, ...Array.from('123456789*0#', digit =>
        h('button', { key: digit, disabled: pending || !!lost || held || (idle && number.length >= (number.startsWith('+') ? 49 : 48)),
          onClick: () => active ? send({ op: 'dtmf', digit }) : setNumber(prev => prev + digit) }, digit)));
      const dot = h('span', { className: `dot ${lost ? 'failed' : registration}` });
      const duration = [Math.floor(elapsed / 60), elapsed % 60].map(n => String(n).padStart(2, '0')).join(':');
      const summary = t(status) + (active ? ` · ${duration}` : registration === 'failed' && state.code ? ` · ${state.code}` : '');
      const heading = t(idle ? online ? 'keypad' : 'account' : call);
      const entries = state.logs || [];
      const text = showLogs ? entries.slice().reverse().map(({at, event, code}) => {
        const time = new Date(at).toTimeString().slice(0, 8);
        return `${time}  ${t(event)}${code ? ` · ${code}` : ''}`;
      }).join('\n') : '';
      async function copyLogs() {
        try { await navigator.clipboard.writeText(text); setCopyStatus('copied'); }
        catch { logField.current?.select(); setCopyStatus('select'); }
      }
      const diagnostics = h('div', { className:'logs' },
        h('textarea', { readOnly:true, ref:logField, 'aria-label':t('logs'), value:text, placeholder:t('empty') }),
        h('div',{className:'row'},
          h('button',{disabled:!text,onClick:copyLogs},t('copy')),
          h('button',{disabled:!text || pending || !!lost,onClick:()=>{setCopyStatus('');send({op:'clearLogs'});}},t('clear')),
          h('span',{className:'minor',role:'status'},copyStatus && t(copyStatus))));
      const code = state.callFailure;
      return h('section', { className: embedded ? 'dsh-sip embedded' : 'dsh-sip', 'aria-label': t('title') },
        h('style', null, css),
        h('div', { className: 'page' },
          h('div', { className: 'row heading' }, h('strong', { className: 'stretch' }, embedded ? heading : t('title')), dot,
            h('span', { className: 'minor', role: 'status' }, summary)),
          h('div', { className: 'controls' },
          h('div',{className:'tools'},
            h('label',null,h('input',{type:'checkbox', checked: state.ringEnabled !== false,
              disabled:pending || !!lost || state.ringEnabled === undefined,
              onChange:e=>send({op:'ring',enabled:e.target.checked})}), t('ring')),
            h('button',{'aria-expanded':showLogs,onClick:()=>{setShowLogs(!showLogs);setCopyStatus('');}},
              t('logs'), showLogs ? '▴' : '▾')),
          showLogs && diagnostics,
          idle && h(IncomingPolicy, {state, send, disabled:pending || !!lost || registering, t}),
          !embedded && h('strong', null, heading),
          (pending || registering || call === 'dialing') && h('progress', { 'aria-label': t(status) }),
          error && h('div', { className: 'error', role: 'alert' }, Object.hasOwn(messages, error) ? t(error) : String(error)),
          !error && code && h('div',{className:'error',role:'alert'},`${t('outbound_failed')} · SIP ${code} ${reasons[code] ? t(reasons[code]) : ''}`),
          state.engineReady === false ? (error !== 'engine_missing' && h('div', { className:'notice', role:'status' }, t('engine_missing'))) :
          idle && !online && !registering ? signIn() : h('div', { className: 'stack' },
            !idle && h('div', { className: 'peer', role: incoming ? 'alert' : undefined }, state.peer || t('unknown')),
            incoming && state.autoAnswer && state.autoAnswerAt != null && h(Countdown, {
              at:state.autoAnswerAt, t, disabled:pending || !!lost,
              onCancel:()=>send({op:'policy',autoAnswer:false,delaySeconds:state.delaySeconds,dnd:false}) }),
            active && (held || muted) && h('div',{className:'call-note',role:'status'},t(held ? 'hold_audio' : 'muted_audio')),
            !idle && h('div', { className: 'row call-controls' },
              incoming && action('answer', () => send({ op: 'answer' }), 'ok', !!lost),
              active && action(muted ? 'unmute' : 'mute', () => send({ op: 'mute', muted: !muted }), muted ? 'accent' : 'sub', !!held || !!lost),
              active && action(held ? 'resume' : 'hold', () => send({ op: 'hold', held: !held }), held ? 'accent' : 'sub', !!lost),
              action(incoming ? 'reject' : 'hangup', () => send({ op: 'hangup' }), 'err')),
            incoming && h('button', { type:'button', className:'plain', disabled:pending || !!lost,
              onClick:()=>send({op:'policy',autoAnswer:false,delaySeconds:state.delaySeconds,dnd:true}) },t('reject_dnd')),
            idle && online && h('div', { className: 'row' },
              h('input', { type: 'tel', className: 'dial stretch', placeholder: t('number'), 'aria-label': t('number'),
                value: number, onChange: e => setNumber(e.target.value.replace(/[\s()-]/g, '')),
                onKeyDown: e => { if (e.key === 'Enter' && !e.repeat) dial(); } }),
              h('button', { title: t('erase'), 'aria-label': t('erase'), disabled: !number, onClick: () => setNumber(number.slice(0, -1)) }, '⌫')),
            (active || (idle && online)) && keys(),
            idle && h('div', { className: 'row' },
              h('button', { className: 'plain', disabled: pending, onClick: () => send({ op: 'unregister' }) }, t('unregister')),
              online && action('dial', dial, 'ok', !number || !!lost))))));
    }

    return {
      inject: ['slots', 'locale', 'connection'],
      apply(ctx) {
        for (const [index, lang] of ['zh','en'].entries()) {
          const dict = Object.fromEntries(Object.entries(messages).map(([key, values]) => [key, values[index]]));
          ctx.effect(() => ctx.locale.register('dsh-sip', lang, dict));
        }
        const id = 'dsh-sip.phone';
        const phone = embedded => h(Phone, { locale: ctx.locale, connection: ctx.connection, embedded });
        ctx.slots.inject('plugins.bundle.config', () => ctx.slots.register({
          name: 'plugins.bundle.config', key: 'dsh-sip',
        }, ({ view }) => view === 'page' ? phone(true) : null));
        ctx.slots.inject('main', () => ctx.slots.register({
          name: 'main', key: id,
        }, () => phone(false)));
        ctx.slots.inject('sidebar.panellist', () => ctx.slots.register({
          name: 'sidebar.panellist', id, order: 2, label: () => ctx.locale.bind('dsh-sip')('title'),
        }, ({ size }) => h('svg', { width: size, height: size, viewBox: '0 0 24 24', fill: 'none',
          stroke: 'currentColor', strokeWidth: 1.8, strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': true },
          h('path', { d: 'M5 3h3l2 5-2.5 2.5a14 14 0 0 0 6 6L16 14l5 2v3a2 2 0 0 1-2 2A18 18 0 0 1 3 5a2 2 0 0 1 2-2Z' }))));
      },
    };
  },
});
