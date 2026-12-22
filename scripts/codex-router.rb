class CodexRouter < Formula
  desc "Choose a Codex worker model and reasoning effort for each prompt"
  homepage "https://github.com/zpresende/codex-router"
  version "@VERSION@"
  license "MIT"

  on_arm do
    url "https://github.com/zpresende/codex-router/releases/download/v@VERSION@/codex-router-darwin-arm64.gz"
    sha256 "@ARM64@"
  end
  on_intel do
    url "https://github.com/zpresende/codex-router/releases/download/v@VERSION@/codex-router-darwin-x64.gz"
    sha256 "@X64@"
  end

  depends_on :macos

  def install
    arch = Hardware::CPU.arm? ? "arm64" : "x64"
    bin.install "codex-router-darwin-#{arch}" => "codex-router"
    chmod 0755, bin/"codex-router"
    odie "Unexpected Codex Router version" unless Utils.safe_popen_read(bin/"codex-router", "--version").strip == version.to_s
  end

  def caveats
    <<~EOS
      Try the offline demo with codex-router demo.
      Run codex-router setup in your Git project to link the Codex hook at
      ~/.local/bin/codex-router and configure routing.
      Before brew uninstall codex-router, disable routing in all checkouts
      and run codex-router uninstall to remove the hook shortcut.
    EOS
  end

  test do
    assert_equal version.to_s, shell_output("#{bin}/codex-router --version").strip
  end
end
