#!/bin/bash
# ═══════════════════════════════════════════════════════════════════════════════
# SCC Sentinel - Native Messaging Host Installer
# ═══════════════════════════════════════════════════════════════════════════════
# Registers the native messaging host with Chrome/Chromium browsers
# ═══════════════════════════════════════════════════════════════════════════════

set -e

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
HOST_NAME="com.scc.sentinel.host"
HOST_PATH="$SCRIPT_DIR/host.cjs"

echo "╔════════════════════════════════════════════════════════════════╗"
echo "║  SCC Sentinel - Native Messaging Host Installer                ║"
echo "╚════════════════════════════════════════════════════════════════╝"
echo ""

# Detect OS
if [[ "$OSTYPE" == "darwin"* ]]; then
    # macOS
    CHROME_DIR="$HOME/Library/Application Support/Google/Chrome/NativeMessagingHosts"
    CHROMIUM_DIR="$HOME/Library/Application Support/Chromium/NativeMessagingHosts"
    BRAVE_DIR="$HOME/Library/Application Support/BraveSoftware/Brave-Browser/NativeMessagingHosts"
elif [[ "$OSTYPE" == "linux-gnu"* ]]; then
    # Linux
    CHROME_DIR="$HOME/.config/google-chrome/NativeMessagingHosts"
    CHROMIUM_DIR="$HOME/.config/chromium/NativeMessagingHosts"
    BRAVE_DIR="$HOME/.config/BraveSoftware/Brave-Browser/NativeMessagingHosts"
else
    echo "❌ Unsupported OS: $OSTYPE"
    exit 1
fi

# Get extension ID
echo "📋 To find your extension ID:"
echo "   1. Open chrome://extensions"
echo "   2. Enable 'Developer mode'"
echo "   3. Load unpacked extension from: $SCRIPT_DIR/../dist"
echo "   4. Copy the extension ID"
echo ""
read -p "Enter your extension ID: " EXTENSION_ID

if [ -z "$EXTENSION_ID" ]; then
    echo "❌ Extension ID is required"
    exit 1
fi

# Create manifest with correct extension ID
MANIFEST_CONTENT=$(cat <<EOF
{
  "name": "$HOST_NAME",
  "description": "SCC Sentinel Native Messaging Host - Enables Claude Code CLI integration",
  "path": "$HOST_PATH",
  "type": "stdio",
  "allowed_origins": [
    "chrome-extension://$EXTENSION_ID/"
  ]
}
EOF
)

# Install for each browser found
install_for_browser() {
    local browser_name=$1
    local target_dir=$2

    if [ -d "$(dirname "$target_dir")" ]; then
        mkdir -p "$target_dir"
        echo "$MANIFEST_CONTENT" > "$target_dir/$HOST_NAME.json"
        echo "✅ Installed for $browser_name"
        echo "   → $target_dir/$HOST_NAME.json"
    fi
}

echo ""
echo "🔧 Installing native messaging host..."
echo ""

install_for_browser "Chrome" "$CHROME_DIR"
install_for_browser "Chromium" "$CHROMIUM_DIR"
install_for_browser "Brave" "$BRAVE_DIR"

echo ""
echo "╔════════════════════════════════════════════════════════════════╗"
echo "║  Installation Complete!                                         ║"
echo "╚════════════════════════════════════════════════════════════════╝"
echo ""
echo "📝 Next steps:"
echo "   1. Restart Chrome"
echo "   2. The extension can now communicate with Claude Code CLI"
echo ""
echo "🧪 Test CLI mode:"
echo "   node $HOST_PATH --cli health"
echo "   node $HOST_PATH --cli events"
echo "   node $HOST_PATH --cli broadcast '{\"message\": \"Hello!\"}'"
echo ""
echo "📡 Extension ID saved: $EXTENSION_ID"
echo "$EXTENSION_ID" > "$SCRIPT_DIR/.extension-id"
