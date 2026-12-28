import type { ConversationDTO } from "@kridora/shared";
import { useState } from "react";
import { ChatPeerProfile } from "@/components/chats/ChatPeerProfile";
import {
  Drawer,
  DrawerContent,
  DrawerDescription,
  DrawerTitle,
} from "@/components/ui/drawer";

export interface ChatDetailsModalProps {
  conversation: ConversationDTO | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onRelationshipChanged?: () => Promise<void> | void;
}

/**
 * Mobile / narrow-tablet Drawer showing the peer's profile snapshot.
 * Wide desktop (`>= 1024px`) renders `ChatProfilePanel` directly as a right sidebar instead.
 */
export function ChatDetailsModal({
  conversation,
  open,
  onOpenChange,
  onRelationshipChanged,
}: ChatDetailsModalProps) {
  const [dropdownContainer, setDropdownContainer] =
    useState<HTMLDivElement | null>(null);

  if (!conversation) return null;

  return (
    <Drawer open={open} onOpenChange={onOpenChange}>
      <DrawerContent
        backdropClassName="bg-black/50 backdrop-blur-[2px]"
        className="cozy-surface-reset"
      >
        <DrawerTitle className="sr-only">
          {conversation.peer.name} profile
        </DrawerTitle>
        <DrawerDescription className="sr-only">
          Player profile details and chat actions for {conversation.peer.name}
        </DrawerDescription>

        <div
          ref={setDropdownContainer}
          className="relative px-4 pt-2 pb-[max(1rem,env(safe-area-inset-bottom))]"
        >
          <ChatPeerProfile
            key={conversation.id}
            conversation={conversation}
            enabled={open}
            dropdownContainer={dropdownContainer}
            onNavigateOut={() => onOpenChange(false)}
            onRelationshipChanged={onRelationshipChanged}
            variant="drawer"
          />
        </div>
      </DrawerContent>
    </Drawer>
  );
}
