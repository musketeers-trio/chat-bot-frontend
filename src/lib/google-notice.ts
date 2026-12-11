/** Friendly text for the error Auth.js leaves in "?error=" when Google sign-in did not complete. */
export function googleNotice(code: string | undefined): string {
  switch (code) {
    case undefined:
    case "CredentialsSignin":
      return "";
    case "google_unverified":
      return "Google no confirmó ese correo. Usa otra cuenta o entra con tu correo y contraseña.";
    case "google_unavailable":
      return "Entrar con Google aún no está disponible. Usa tu correo y contraseña.";
    case "google_denied":
      return "Esa cuenta no tiene acceso. Si crees que es un error, escríbenos.";
    case "AccessDenied":
      return "No pudimos entrar con Google. Intenta de nuevo o usa tu correo y contraseña.";
    default:
      return "No pudimos entrar con Google. Intenta de nuevo en un momento.";
  }
}
