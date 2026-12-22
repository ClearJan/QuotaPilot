#!/bin/bash
# Build a Windows x64 portable archive using LLVM-MinGW on a Unix host.
set -euo pipefail
cd "$(dirname "$0")/.."
mkdir -p release .build
version=$(node -p 'require("./package.json").version')
name="QuotaPilot-$version-Windows-x64"
target=x86_64-pc-windows-gnullvm
if [[ "$*" != *--package-only* ]]; then
  export CC_x86_64_pc_windows_gnullvm=x86_64-w64-mingw32-clang
  export CXX_x86_64_pc_windows_gnullvm=x86_64-w64-mingw32-clang++
  export RC_x86_64_pc_windows_gnullvm=x86_64-w64-mingw32-windres
  export CARGO_TARGET_X86_64_PC_WINDOWS_GNULLVM_LINKER=x86_64-w64-mingw32-clang
  npm run build
  cargo build --manifest-path src-tauri/Cargo.toml --locked --release --target "$target" --features tauri/custom-protocol
fi
stage=$(mktemp -d .build/windows.XXXXXXXX)
bin="src-tauri/target/$target/release"
mkdir "$stage/QuotaPilot"
cp "$bin/QuotaPilot.exe" "$bin/WebView2Loader.dll" README.md README.zh-CN.md LICENSE THIRD_PARTY_NOTICES.txt SECURITY.md "$stage/QuotaPilot/"
cat > "$stage/QuotaPilot/START.txt" <<'INFO'
QuotaPilot for Windows x64
Extract the whole directory before launching QuotaPilot.exe.
Keep WebView2Loader.dll next to the executable.
The Microsoft Edge WebView2 Evergreen Runtime must be installed.
https://developer.microsoft.com/en-us/microsoft-edge/webview2/

This is a portable build. The application stores preferences in your
user profile. Read README.md for setup, account privacy, and usage.

WebView2Loader.dll is part of the Microsoft Edge WebView2 SDK.
Copyright Microsoft Corporation. All rights reserved.
https://learn.microsoft.com/en-us/microsoft-edge/webview2/
INFO
root="$PWD"
(cd "$stage" && zip -qr -X "$name.zip" QuotaPilot)
unzip -tq "$stage/$name.zip"
mv "$stage/$name.zip" "$root/release/"
echo "release/$name.zip"
