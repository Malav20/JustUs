  // ─── Chat: sent to whoever is in the party, kept only in this tab ───────────
  const MAX_CHAT_MESSAGES = 200;
  const MAX_CHAT_LENGTH = 500;

  let chatMessages = readSession("justus_chat") || []; // { name, text, isMine }
  let unreadCount = 0;

  function addChatMessage(message) {
    chatMessages = [...chatMessages, message].slice(-MAX_CHAT_MESSAGES);
    saveSession("justus_chat", chatMessages);
    renderChat();
  }

  function sendChat(text) {
    const message = text.trim().slice(0, MAX_CHAT_LENGTH);
    if (!message) return false;
    if (!isConnected || !isInParty()) {
      showNotice("Not connected. Try again in a moment.");
      return false;
    }
    sendToParty("CHAT", { text: message });
    addChatMessage({ name: "You", text: message, isMine: true });
    return true;
  }

  function receiveChat(payload) {
    const text = String(payload.text || "").slice(0, MAX_CHAT_LENGTH);
    if (!text) return;
    const name = labelOf(payload.from);
    addChatMessage({ name, text, isMine: false });
    if (isChatVisible()) return;
    unreadCount++;
    showNotice(`${name}: ${text}`);
    renderPanel();
  }

  function clearChat() {
    chatMessages = [];
    unreadCount = 0;
    saveSession("justus_chat", null);
    renderChat();
  }
