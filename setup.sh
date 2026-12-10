#!/usr/bin/env bash
# setup.sh        full bootstrap: Homebrew, Brewfile, links, oh-my-zsh, TPM
# setup.sh link   links only (stow every package, link shared skills for Claude Code)
set -euo pipefail

DOTFILES="$(cd "$(dirname "$0")" && pwd)"
PACKAGES=(config zsh vscode claude agents pi scripts)

link() {
  # Pre-create dirs that hold runtime state or non-repo files, so stow links
  # files inside them instead of folding the whole dir into the repo.
  mkdir -p "$HOME/.config" "$HOME/bin" "$HOME/.local/bin" "$HOME/.agents" \
    "$HOME/.claude/skills" "$HOME/.claude/hooks" \
    "$HOME/.pi/agent/extensions" "$HOME/.pi/agent/config" \
    "$HOME"/.config/{cmux,herdr,zed,television,rift,paneru}

  # A stock ~/.zshrc would block the stow link.
  if [[ -f "$HOME/.zshrc" && ! -L "$HOME/.zshrc" ]]; then
    mv "$HOME/.zshrc" "$HOME/.zshrc.pre-dotfiles"
  fi

  stow --dir="$DOTFILES" --target="$HOME" --ignore='\.DS_Store' "${PACKAGES[@]}"

  # Claude Code doesn't read ~/.agents/skills; link each shared skill in.
  local skill
  for skill in "$DOTFILES"/agents/.agents/skills/*/; do
    skill="$(basename "$skill")"
    [[ -e "$HOME/.claude/skills/$skill" || -L "$HOME/.claude/skills/$skill" ]] || ln -s "../../.agents/skills/$skill" "$HOME/.claude/skills/$skill"
  done
}

install_brew() {
  if ! command -v brew &>/dev/null; then
    sudo -v  # the non-interactive installer cannot prompt for a password
    NONINTERACTIVE=1 /bin/bash -c "$(curl -fsSL https://raw.githubusercontent.com/Homebrew/install/HEAD/install.sh)"
  fi

  local brew_bin="" candidate
  for candidate in /opt/homebrew/bin/brew /usr/local/bin/brew /home/linuxbrew/.linuxbrew/bin/brew; do
    [[ -x "$candidate" ]] && { brew_bin="$candidate"; break; }
  done
  [[ -n "$brew_bin" ]] || { echo "❌ Homebrew install failed: no brew binary found." >&2; exit 1; }
  eval "$("$brew_bin" shellenv)"

  local rc line="eval \"\$($brew_bin shellenv)\""
  for rc in "$HOME/.bashrc" "$HOME/.zprofile"; do
    grep -qsF "$line" "$rc" || echo "$line" >> "$rc"
  done

  brew update && brew upgrade
  brew bundle --file="$DOTFILES/Brewfile" || echo "⚠️  Some Brewfile entries failed; see above."
}

install_oh_my_zsh() {
  if [[ ! -d "$HOME/.oh-my-zsh" ]]; then
    sh -c "$(curl -fsSL https://raw.githubusercontent.com/ohmyzsh/ohmyzsh/master/tools/install.sh)" "" --unattended --keep-zshrc
  fi
  local p10k="$HOME/.oh-my-zsh/custom/themes/powerlevel10k"
  [[ -d "$p10k" ]] || git clone --depth=1 https://github.com/romkatv/powerlevel10k.git "$p10k"
}

install_tpm() {
  local tpm="$HOME/.tmux/plugins/tpm"
  [[ -d "$tpm" ]] || git clone --depth=1 https://github.com/tmux-plugins/tpm "$tpm"
}

case "${1:-all}" in
  link) link ;;
  all)
    install_brew
    link
    install_oh_my_zsh
    install_tpm
    echo "✅ Setup complete!"
    exec zsh
    ;;
  *) echo "usage: $0 [all|link]" >&2; exit 1 ;;
esac
