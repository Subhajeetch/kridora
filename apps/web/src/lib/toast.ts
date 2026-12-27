import { Toast } from "@base-ui/react/toast";

export function createFeedback() {
  const manager = Toast.createToastManager();

  function show(type: "error" | "success", message: string) {
    manager.add({
      // Update in place so a successful retry replaces the previous failure.
      id: "action-feedback",
      title: message,
      type,
      priority: type === "error" ? "high" : "low",
      timeout: type === "error" ? 6000 : 3000,
    });
  }

  return {
    manager,
    error: (message: string) => show("error", message),
    success: (message: string) => show("success", message),
  };
}

export const toast = createFeedback();
