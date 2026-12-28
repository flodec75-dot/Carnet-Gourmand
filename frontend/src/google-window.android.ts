import Constants, { ExecutionEnvironment } from "expo-constants";

/** Fenêtre Google d'Android. Elle est absente d'Expo Go, qui passe par le navigateur. */
export const canUseGoogleWindow = Constants.executionEnvironment !== ExecutionEnvironment.StoreClient;

// Chargé à l'utilisation seulement : l'import échouerait dans Expo Go.
const load = async () => (await import("react-native-nitro-google-signin")).GoogleOneTapSignIn;

/** Fait choisir un compte Google. Renvoie le jeton signé par Google, ou null si la personne a annulé. */
export async function askGoogleAccount(clientId: string, nonce: string): Promise<string | null> {
  const google = await load();
  google.configure({ webClientId: clientId, nonce });
  const response = await google.presentExplicitSignIn();
  if (response.type === "cancelled") return null;
  const token = response.data?.idToken;
  if (!token) throw new Error(`google window: ${response.type}`);
  return token;
}

export async function forgetGoogleAccount(): Promise<void> {
  if (canUseGoogleWindow) await (await load()).signOut();
}
