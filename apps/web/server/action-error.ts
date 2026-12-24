import "server-only";
import { authFailure } from "./auth";

/**
 * For a server action's catch block. A sign-in or permission problem becomes its message; anything else is logged
 * (message only, never form data) and shown as a plain sentence, so the page keeps working instead of answering 500.
 */
export function actionFailure(error: unknown, action: string): { ok: false; message: string } {
  try {
    return { ok: false, message: authFailure(error).error };
  } catch (unexpected) {
    console.error(`${action} failed:`, unexpected instanceof Error ? unexpected.message : "unknown error");
    return { ok: false, message: "Something went wrong on the server. Try again; if it keeps happening, tell the administrator." };
  }
}
