/** La fenêtre Google du téléphone n'existe que sur Android (voir google-window.android.ts). */
export const canUseGoogleWindow = false;

export async function askGoogleAccount(_clientId: string, _nonce: string): Promise<string | null> {
  return null;
}

export async function forgetGoogleAccount(): Promise<void> {}
