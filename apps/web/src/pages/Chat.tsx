import { ChatView } from "../components/ChatView.tsx";

export function Chat() {
  return (
    <>
      <h1 className="mb-4 text-xl font-semibold">Chat</h1>
      <ChatView chatPath="/api/chats/global" />
    </>
  );
}
