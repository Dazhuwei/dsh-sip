# Third-party notices / 第三方许可

The GPL-3.0-only declaration covers original project code. Upstream code retains its own terms. This source package does not include dependency archives or a compiled engine.

| Build dependency | Source and terms |
| --- | --- |
| [PJPROJECT 2.18](https://github.com/pjsip/pjproject/tree/2.18) | The [PJSUA header](https://github.com/pjsip/pjproject/blob/2.18/pjsip/include/pjsua-lib/pjsua.h) permits GPL version 2 or later. This build relies on the version 3 option for that code. [Upstream GPLv2 text](native/LICENSE-PJSIP.txt). |
| [OpenSSL 3.5.6](https://github.com/openssl/openssl/tree/openssl-3.5.6) | [Apache License 2.0](native/LICENSE-OpenSSL.txt). |

[Build script](native/build.sh): pinned tags, SHA-256 checks and build options. The above list identifies direct dependencies, not all transitive codecs or libraries.

Before redistributing binaries, inventory the exact linked components, verify their licenses, preserve applicable notices and provide corresponding source and build scripts as required. Local ad hoc signing is not Developer ID signing or notarization.

源码包不含上游依赖源码包或预编译引擎。上表仅列直接依赖。对外分发二进制前，应逐项核查实际链接的编解码器及其他库，保留适用声明并按许可提供完整对应源码和构建脚本。本机临时签名不等于开发者签名或公证。
