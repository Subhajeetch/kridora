import { Toast } from "@base-ui/react/toast";
import { CircleAlert, CircleCheck, X } from "lucide-react";
import { useSyncExternalStore } from "react";
import { toast } from "@/lib/toast";

function subscribeFullscreen(update: () => void) {
  document.addEventListener("fullscreenchange", update);
  document.addEventListener("webkitfullscreenchange", update);
  return () => {
    document.removeEventListener("fullscreenchange", update);
    document.removeEventListener("webkitfullscreenchange", update);
  };
}

function getFullscreenContainer() {
  const doc = document as Document & { webkitFullscreenElement?: Element };
  const target = doc.fullscreenElement ?? doc.webkitFullscreenElement;
  return target instanceof HTMLElement ? target : document.body;
}

function ToastList() {
  const { toasts } = Toast.useToastManager();
  return (
    <Toast.Viewport className="pointer-events-none fixed inset-x-3 top-[max(0.75rem,env(safe-area-inset-top))] z-[10000] mx-auto flex max-w-sm flex-col gap-2 outline-none">
      {toasts.map((item) => (
        <Toast.Root
          key={item.id}
          toast={item}
          swipeDirection={["up", "right", "left"]}
          className="pointer-events-auto flex items-center gap-3 rounded-2xl border border-black/10 bg-white py-2 pr-2 pl-4 text-sm font-medium text-[#302621] shadow-lg transition-opacity data-limited:hidden data-ending-style:opacity-0 data-starting-style:opacity-0 motion-reduce:transition-none"
        >
          {item.type === "error" ? (
            <CircleAlert className="size-5 shrink-0 text-rose-600" />
          ) : (
            <CircleCheck className="size-5 shrink-0 text-emerald-700" />
          )}
          <Toast.Title className="min-w-0 flex-1 wrap-anywhere" />
          <Toast.Close
            aria-label="Dismiss notification"
            className="grid size-9 shrink-0 cursor-pointer place-items-center rounded-full text-stone-500 hover:bg-stone-100 focus-visible:ring-2 focus-visible:ring-orange-500"
          >
            <X className="size-4" />
          </Toast.Close>
        </Toast.Root>
      ))}
    </Toast.Viewport>
  );
}

// Native modal dialogs live above every body portal and need an inline viewport.
export function Toaster({ inline }: { inline?: typeof toast }) {
  const fullscreen = useSyncExternalStore(
    subscribeFullscreen,
    getFullscreenContainer,
  );
  return (
    <Toast.Provider toastManager={(inline ?? toast).manager}>
      {inline ? (
        <ToastList />
      ) : (
        <Toast.Portal container={fullscreen} aria-live="off">
          <ToastList />
        </Toast.Portal>
      )}
    </Toast.Provider>
  );
}
