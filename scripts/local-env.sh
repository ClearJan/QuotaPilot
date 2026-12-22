# Source from the project root on this Mac to use the project-local toolchain.
if [ -x "$PWD/.build/cargo/bin/cargo" ] && [ -d "$PWD/.build/rustup" ]; then
  export CARGO_HOME="$PWD/.build/cargo"
  export RUSTUP_HOME="$PWD/.build/rustup"
  export PATH="$CARGO_HOME/bin:$PATH"
fi
if [ -x "$PWD/.build/llvm/bin/x86_64-w64-mingw32-clang" ]; then
  export PATH="$PWD/.build/llvm/bin:$PATH"
fi
