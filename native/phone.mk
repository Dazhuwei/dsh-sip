include .build/tls/pjproject-2.18/build.mak

PHONE_LIBS = $(APP_LDFLAGS) $(APP_LDLIBS) -lc++ -framework Foundation -framework AVFoundation -Wl,-sectcreate,__TEXT,__info_plist,Info.plist
phone: phone.m Info.plist phone.mk
	clang -fobjc-arc $(APP_CFLAGS) -O2 -o $@ $< $(PHONE_LIBS)
	codesign --force --sign - $@

.PHONY: loopback-test
TEST_BIN ?= .build/phone-loopback-test
loopback-test: phone.m Info.plist phone.mk
	clang -fobjc-arc $(APP_CFLAGS) -DDSH_SIP_LOOPBACK_TEST=1 -O2 -o "$(TEST_BIN)" $< $(PHONE_LIBS)
	codesign --force --sign - "$(TEST_BIN)"
