![DSH SIP Softphone: SIP calling inside your workspace with auto-answer, Do Not Disturb and call hold](assets/sip-en.png)

# DSH SIP Softphone

[![Version](https://img.shields.io/github/package-json/v/Dazhuwei/dsh-sip?label=version)](package.json)
[![License GPL-3.0-only](https://img.shields.io/badge/license-GPL--3.0--only-0f766e)](LICENSE)
[![macOS Apple Silicon](https://img.shields.io/badge/macOS-Apple%20Silicon-334155)](#platform-support)

[中文](README.md) | [GPL-3.0-only](LICENSE) | [Third-party notices](THIRD_PARTY_NOTICES.md)

An independent community plugin for DeepSeek Harness on Apple Silicon Macs. Make and receive calls, mute the microphone, send DTMF tones and review diagnostic events.

> **This plugin is a SIP softphone client only. It does not provide phone service or a SIP account.**
> You need an active SIP line. Ask your provider or phone system administrator for the **SIP registrar address and port, extension or username, and authentication password**. Enter these details in the plugin and register successfully before making or receiving calls.

Calls may incur charges. Not for emergency calls.

## Platform support

> This source package requires a local build. **Windows has not been ported or tested and is not supported.**

Development and testing have been limited to an Apple Silicon MacBook. Other Mac models, including Intel Macs, are unverified. No Windows or Linux engine or build instructions are provided.

## Call controls

- Auto-answer is off by default. When enabled, it can activate the microphone even after you leave the phone page. The delay is 0–60 seconds (default: 3). Turn it off or unregister before stepping away.
- Do Not Disturb disables auto-answer and rejects ringing and new calls without interrupting an active call.
- Mute silences your microphone. Local hold pauses two-way audio and plays waiting music to the remote party without requesting PBX hold.

## Preview

<img src="assets/dialer.png" alt="Dialer" width="46%"> <img src="assets/settings.png" alt="Account settings" width="46%">

The previews use sample extensions and simulated registration, not live calls.

## Build and install

For an existing package installation, run the commands below in the installed `dsh-sip` directory containing `native`, then reload the page. Do not add a second local copy. Builds never run automatically. Rebuild in the new package directory if the engine is missing after an upgrade.

Use a path without spaces. Install Xcode Command Line Tools and Node.js (tested locally with 23.7.0). From the plugin root, with internet access, run:

```sh
bash native/build.sh
node --test test/*.test.js
```

The build downloads and verifies dependencies and creates `native/phone` locally. No executable ships with this source release. Check for failed or skipped tests. Loopback tests cannot confirm audio or PBX compatibility.

For a source checkout, add the plugin root as a local directory in DSH plugin management. Keep the directory in place. Open the softphone from the sidebar or plugin settings.

## First call

Enter a server such as `pbx.example.com:5060`, an extension and a password. Optionally specify a single proxy such as `proxy.example.com:5070` for registration and outgoing calls. Omit `sip:`. The authentication user defaults to the extension and the domain to the server hostname.

Register a test extension, call a second authorized extension and check audio in both directions. Retry after granting microphone access. All local owner pages share one line. Closing the page does not hang up. Hang up and unregister before leaving.

Use a trusted local host. UDP and TCP do not encrypt signaling. TLS does not guarantee encrypted audio. Review diagnostics before sharing; never post credentials, call records or packet captures. The software comes without warranty.

## Reporting issues

Include the [plugin version](package.json), DSH and macOS versions, chip model, steps to reproduce and actual result. Redact extensions, phone numbers and server addresses from screenshots and logs.
