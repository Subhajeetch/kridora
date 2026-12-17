import type { ConversationDTO } from "@kridora/shared";
import { useState } from "react";
import { ChatPeerProfile } from "@/components/chats/ChatPeerProfile";
import { buttonVariants } from "@/components/ui/button";
import {
  Drawer,
  DrawerClose,
  DrawerContent,
  DrawerDescription,
  DrawerFooter,
  DrawerTitle,
} from "@/components/ui/drawer";
import { cn } from "@/lib/utils";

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

        <div ref={setDropdownContainer} className="relative px-4 pt-3">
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

        <DrawerFooter className="pt-3">
          <DrawerClose
            className={cn(buttonVariants({ variant: "secondary" }), "w-full")}
          >
            Close
          </DrawerClose>
        </DrawerFooter>
      </DrawerContent>
    </Drawer>
  );
}
