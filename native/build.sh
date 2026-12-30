#!/bin/bash
set -euo pipefail
if [[ $(uname -s) != Darwin ]]; then
  echo 'This engine requires macOS on Apple Silicon.' >&2
  exit 1
fi
if [[ $(uname -m) != arm64 ]]; then
  if [[ $(/usr/sbin/sysctl -in sysctl.proc_translated) == 1 ]]; then
    exec /usr/bin/arch -arm64 /bin/bash "$0" "$@"
  fi
  echo 'This engine requires an Apple Silicon Mac.' >&2
  exit 1
fi
cd "$(dirname "$0")"
root="$PWD"
mkdir -p .build
cd .build
export SDKROOT="$(xcrun --show-sdk-path)"
export CPLUS_INCLUDE_PATH="$SDKROOT/usr/include/c++/v1"
fetch() {
  if [[ ! -f "$1" ]]; then
    curl --retry 2 -fLsS "https://codeload.github.com/$2/tar.gz/refs/tags/$3" -o "$1"
  fi
  printf '%s  %s\n' "$4" "$1" | shasum -a 256 -c -
  tar -xzf "$1"
}
if [[ ! -f openssl-openssl-3.5.6/libssl.a ]]; then
  fetch ssl.tar.gz openssl/openssl openssl-3.5.6 a572efd967f99e2dc8228c46ba45410948d5b9a343f1e0271b9960298982866b
  (cd openssl-openssl-3.5.6
   ./Configure no-shared no-tests no-module no-apps no-autoload-config
   make -j6 build_libs)
fi
if [[ ! -f tls/pj-ready ]]; then
  mkdir -p openssl-openssl-3.5.6/lib
  cp openssl-openssl-3.5.6/lib{ssl,crypto}.a openssl-openssl-3.5.6/lib/
  mkdir -p tls
  cd tls
  fetch ../pj.tar.gz pjsip/pjproject 2.18 3b5e875d6023e608b3230901cc50b08582d8483a647d0c11578ac29f39101634
  (cd pjproject-2.18
   ./configure --disable-darwin-ssl --with-ssl="$root/.build/openssl-openssl-3.5.6" \
    --disable-video --disable-sdl --disable-ffmpeg --disable-v4l2 --disable-opencore-amr \
    --disable-silk --disable-opus --disable-libyuv --disable-libwebrtc --disable-libwebrtc-aec3 \
    --disable-vpx --disable-openh264 --disable-lyra
   make -j6 lib)
  touch pj-ready
fi
cd "$root"
make -f phone.mk
