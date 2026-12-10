#!/bin/bash

set -e

OS=$(uname -s)

if [[ "$OS" == "Darwin" ]]; then
  echo "🍏 Detected macOS"

  # Check for Xcode Command Line Tools
  if ! xcode-select -p &>/dev/null; then
    echo "📦 Installing Xcode Command Line Tools..."
    xcode-select --install;

    # Wait until installed
    until xcode-select -p &>/dev/null; do
      sleep 5
    done
  fi

elif [[ "$OS" == "Linux" ]]; then
  echo "🐧 Detected Linux"
  # Add Linux-specific setup here if needed
  # Homebrew on Linux needs these
  SUDO=""; [[ $EUID -ne 0 ]] && SUDO="sudo"
  $SUDO apt-get update
  $SUDO apt-get install -y build-essential procps curl file git

else
  echo "❌ Unsupported OS: $OS"
  exit 1
fi




