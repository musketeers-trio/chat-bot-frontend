import { plainReply } from "./emotion-tags";

const plain = (s: string) => s.toLowerCase().normalize("NFD").replace(/\p{M}/gu, "");
const any = (t: string, words: string[]) => words.some((w) => t.includes(w));

/**
 * A made-up answer with emotion tags, for trying a Dot out when the server has no AI key. It reads
 * a few keywords of what the person wrote; the real agent decides its own tags.
 */
export function mockDotReply(message: string, emotions: boolean): string {
  const t = plain(message);
  let r: string;
  if (any(t, ["gracias", "genial", "perfecto", "excelente", "buenisimo"])) r = "[feliz] ¡Con muchísimo gusto! Me alegra haberte ayudado. [feliz] Si necesitas algo más, aquí estoy.";
  else if (any(t, ["hola", "buenas", "buenos dias", "buen dia", "hey"])) r = "[feliz] ¡Hola! Qué gusto saludarte. [neutral] ¿En qué te puedo ayudar hoy?";
  else if (any(t, ["urgente", "rapido", "ya mismo", "cuanto antes", "emergencia"])) r = "[sorprendido] ¡Entendido, es urgente! [pensativo] Déjame revisarlo ahora mismo… [neutral] Dame un momento y te cuento.";
  else if (any(t, ["problema", "error", "no funciona", "fallo", "queja", "mal servicio", "pesimo", "reclamo", "molesto"])) r = "[triste] Lamento mucho que estés pasando por esto. [pensativo] Déjame revisar qué ocurrió… [neutral] Vamos a resolverlo juntos. ¿Me das más detalles?";
  else if (any(t, ["precio", "cuanto cuesta", "costo", "valor", "tarifa"])) r = "[pensativo] Mmm, déjame buscar el precio exacto… [feliz] ¡Listo! Te lo confirmo en un momento. ¿Es para uso personal o de empresa?";
  else if (any(t, ["?", "como", "cuando", "donde", "que ", "por que", "puedo"])) r = "[pensativo] Buena pregunta, déjame pensarlo un segundo… [feliz] Con gusto te explico. ¿Quieres que empecemos por lo más importante?";
  else r = "[pensativo] Mmm, déjame ver… [neutral] Entiendo. [feliz] Cuéntame un poco más y te ayudo con eso.";
  return emotions ? r : plainReply(r);
}
