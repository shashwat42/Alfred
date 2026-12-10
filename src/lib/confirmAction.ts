export interface ConfirmationOptions {
  title: string;
  description: string;
  item?: string;
  confirmLabel?: string;
  cancelLabel?: string;
}
export interface ConfirmationRequest extends ConfirmationOptions { resolve: (accepted: boolean) => void }

/** A missing host cancels safely rather than performing an unconfirmed action. */
export function confirmAction(options: ConfirmationOptions): Promise<boolean> {
  return new Promise(resolve => {
    const event = new CustomEvent<ConfirmationRequest>("alfred:confirm", { cancelable: true, detail: { ...options, resolve } });
    if (window.dispatchEvent(event)) resolve(false);
  });
}
