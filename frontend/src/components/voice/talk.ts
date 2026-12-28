/**
 * Voice commands, part 16: small talk. "How are you?", "what time is it?", "who are you?". People say
 * such things to a voice, and an answer makes it pleasant to work with. Nothing is looked up. The
 * same question gets another wording the next time. Pure code.
 */
import { plain, type Lang, type Word } from "./words";

export type Chat = "how" | "who" | "time" | "date" | "robot" | "joke" | "kind" | "sorry" | "bad" | "weather" | "wait" | "back" | "love" | "name" | "me" | "speak" | "where";

/** One line per topic: how it is said in English, then in Spanish. */
const SAID: Array<[Chat, string, string]> = [
  [
    "how",
    "how are you,how are you doing,how are you today,how are you doing today,how is it going,hows it going,whats up,what is up,how do you do,how have you been,you ok,are you ok,are you okay,how are things with you,hello how are you,hi how are you,hey how are you",
    "como estas,como estas hoy,como esta usted,como te va,que tal,que tal estas,como andas,todo bien,que onda,como has estado,hola como estas,hola que tal,como te sientes",
  ],
  [
    "who",
    "who are you,what are you,what is this,tell me about yourself,introduce yourself,what do you know,what do you know about",
    "quien eres,quien eres tu,que eres,que eres tu,hablame de ti,presentate,cuentame de ti,que sabes",
  ],
  [
    "me",
    "who am i,what is my name,whats my name,do you know my name,do you know who i am,who am i signed in as,who is signed in,who is logged in",
    "quien soy,quien soy yo,como me llamo,cual es mi nombre,sabes mi nombre,sabes quien soy,sabes como me llamo",
  ],
  ["name", "what is your name,whats your name,do you have a name,what should i call you,what can i call you", "como te llamas,cual es tu nombre,tienes nombre,como te digo"],
  [
    "time",
    "what time is it,whats the time,what is the time,tell me the time,do you know the time,do you have the time,what time is it now,time please",
    "que hora es,que horas son,dime la hora,me dices la hora,tienes la hora,sabes que hora es,que hora es ahora",
  ],
  [
    "date",
    "what day is it,what day is it today,what day is today,whats the date,what is the date,whats todays date,what is todays date,what is the date today,whats the date today,todays date,which day is it",
    "que dia es,que dia es hoy,que fecha es,que fecha es hoy,cual es la fecha,cual es la fecha de hoy,a cuantos estamos,a que estamos,en que fecha estamos,dime la fecha",
  ],
  [
    "robot",
    "are you a robot,are you real,are you human,are you a person,are you an ai,are you a computer,is this a robot,are you a human,am i talking to a robot",
    "eres un robot,eres una maquina,eres real,eres humano,eres humana,eres una persona,eres una ia,eres inteligencia artificial,estoy hablando con un robot",
  ],
  [
    "joke",
    "tell me a joke,tell a joke,say something funny,make me laugh,do you know a joke,do you know any jokes,another joke,tell me another joke",
    "cuentame un chiste,dime un chiste,di algo gracioso,hazme reir,sabes un chiste,sabes chistes,otro chiste,cuentame otro chiste",
  ],
  [
    "kind",
    "you are great,youre great,you are awesome,youre awesome,you are amazing,youre amazing,you are smart,youre smart,you are good,youre good,you are the best,youre the best,i like you,you are so smart,youre so smart,that was great,that is great,thats great,that is amazing,thats amazing,very good,very nice,nice job,great job,good work,excellent,perfect,beautiful,wow",
    "eres genial,eres increible,eres inteligente,eres muy inteligente,eres buena,eres bueno,eres lo maximo,eres el mejor,eres la mejor,me caes bien,me gustas,que bien,muy bien,que bueno,buenisimo,excelente,perfecto,estuvo genial,que inteligente",
  ],
  ["love", "i love you,love you,will you marry me,marry me", "te amo,te quiero,te quiero mucho,casate conmigo,te casas conmigo"],
  ["sorry", "sorry,im sorry,i am sorry,my bad,excuse me,sorry about that", "perdon,lo siento,disculpa,disculpame,perdoname,mala mia"],
  [
    "bad",
    "you are wrong,youre wrong,you are stupid,youre stupid,you are dumb,youre dumb,you are useless,youre useless,this is stupid,this is not working,this isnt working,this doesnt work,it doesnt work,it does not work,it is not working,its not working,you dont understand,you dont understand me,you do not understand me,you didnt understand,you are not listening,youre not listening,that is bad,bad job",
    "estas mal,eres tonto,eres tonta,eres inutil,no sirves,esto no sirve,no funciona,esto no funciona,no me entiendes,no entiendes,no entendiste,no me entendiste,no me escuchas,no me estas escuchando,que mal,no me hiciste caso",
  ],
  [
    "weather",
    "how is the weather,hows the weather,what is the weather,whats the weather,how is the weather today,hows the weather today,what is the weather today,whats the weather today,what is the weather like,whats the weather like,is it going to rain,will it rain,will it rain today,will it rain tomorrow,is it going to rain today,is it going to rain tomorrow,what is the weather tomorrow,whats the weather tomorrow",
    "como esta el clima,como esta el tiempo,que tiempo hace,que clima hace,va a llover,va a llover hoy,va a llover manana,como esta el clima hoy,como va a estar el clima,como estara el clima manana",
  ],
  [
    "wait",
    "wait,wait a minute,wait a second,wait a moment,hold on,hold on a second,hold on a minute,one moment,one second,one minute,just a moment,just a second,just a minute,give me a second,give me a minute,give me a moment,hang on,let me check,let me see,let me look,let me think,let me see,let me think about it",
    "espera,esperame,espera un momento,espera un minuto,espera un segundo,un momento,un momentito,un segundo,un minuto,dame un momento,dame un segundo,dame un minuto,aguanta,aguantame,dejame pensar,dejame ver,espera tantito",
  ],
  ["back", "im back,i am back,ok im back,i am here,im here", "ya volvi,ya regrese,ya estoy aqui,aqui estoy,ya llegue,volvi"],
  [
    "where",
    "where am i,where are we,where am i now,what page is this,which page is this,what page am i on,which page am i on,what page are we on,what screen is this,which screen is this,what is this page,whats this page,what is this screen,what am i looking at,what am i seeing",
    "donde estoy,donde estamos,donde estoy ahora,que pagina es esta,cual pagina es esta,en que pagina estoy,en que pagina estamos,que es esta pagina,que pantalla es esta,en que pantalla estoy,que estoy viendo,que estoy mirando",
  ],
  [
    "speak",
    "what languages do you speak,which languages do you speak,what language do you speak,which language do you speak,how many languages do you speak,what languages do you know,what languages do you understand,which languages do you understand,do you speak spanish,do you speak english,do you understand spanish,do you understand english,do you know spanish,do you know english",
    "que idiomas hablas,que idioma hablas,cuantos idiomas hablas,en que idiomas hablas,cuales idiomas hablas,que idiomas entiendes,que idiomas sabes,hablas espanol,hablas ingles,entiendes espanol,entiendes ingles,sabes espanol,sabes ingles,sabes hablar espanol,sabes hablar ingles,me entiendes en espanol",
  ],
];
const KNOWN = new Map(
  SAID.flatMap(([chat, en, es]) => [...en.split(",").map((p) => [plain(p), { chat, lang: "en" as Lang }] as const), ...es.split(",").map((p) => [plain(p), { chat, lang: "es" as Lang }] as const)]),
);

/** Only when the whole sentence is small talk: "wait, open the customers" is a command. */
export function readChat(said: Word[]): { chat: Chat; lang: Lang } | null {
  const text = said.map((w) => w.n).join(" ");
  return KNOWN.get(text) ?? KNOWN.get(text.replace(/^(?:ok|okay|hey|well|and|so|bueno|oye|y|pues) /, "").replace(/ (?:please|today|por favor|hoy)$/, "")) ?? null;
}

/* ------------------------------------------------------------------ how it speaks */

/** What people say around "faster": "can you talk just a little bit faster, please". */
const AROUND = new Set(
  plain(
    "can could would will you please talk talking speak speaking go say read it is that this the voice even still a an little bit lot much way some more than now again be make just ok okay and but your yourself to i need want for me " +
      "puedes podrias puede hablar hablas hable habla hablame hablarme ve vas un una poco poquito mucho todavia aun ahora otra vez por favor porfa y que sea hazlo lo la le el tu voz di dilo lee leelo pon ponlo quiero es",
  ).split(" "),
);
type Tone = { do: "speed" | "volume"; by: -1 | 1; lang: Lang };
/** "Faster", and "too slow". Spanish has one word for both: "más rápido", "muy rápido". */
const TONES: Array<[RegExp, RegExp, Omit<Tone, "lang">, Lang]> = [
  [/^(?:faster|quicker|quickly)$/, /^slow$/, { do: "speed", by: 1 }, "en"],
  [/^(?:slower|slowly)$/, /^(?:fast|quick)$/, { do: "speed", by: -1 }, "en"],
  [/^louder$/, /^(?:quiet|soft)$/, { do: "volume", by: 1 }, "en"],
  [/^(?:softer|quieter)$/, /^loud$/, { do: "volume", by: -1 }, "en"],
  [/^(?:rapido|aprisa|deprisa)$/, /^(?:lento|lenta|despacio)$/, { do: "speed", by: 1 }, "es"],
  [/^(?:lento|lenta|despacio|despacito)$/, /^(?:rapido|aprisa|deprisa)$/, { do: "speed", by: -1 }, "es"],
  [/^(?:alto|fuerte|recio)$/, /^(?:bajo|bajito|quedo)$/, { do: "volume", by: 1 }, "es"],
  [/^(?:bajo|bajito|quedo|suave)$/, /^(?:alto|fuerte|recio)$/, { do: "volume", by: -1 }, "es"],
];
/** "Even faster", "not so loud", "un poco más despacio": only when the sentence is about nothing else. */
export function readTone(said: Word[]): Tone | null {
  const list = said.map((w) => w.n);
  if (list.length > 10) return null;
  const rest = list.filter((w) => !AROUND.has(w)).join(" ");
  for (const [more, less, tone, lang] of TONES) {
    const key = lang === "es" ? /^mas (\w+)$/.exec(rest)?.[1] : rest;
    if (key && more.test(key)) return { ...tone, lang };
    const much = /^(?:not )?(?:too|so|quite) (\w+)$|^(?:no )?(?:muy|tan|demasiado) (\w+)$/.exec(rest);
    const other = lang === "en" ? much?.[1] : much?.[2];
    if (other && less.test(other)) return { ...tone, lang };
  }
  return null;
}

const LINES: Record<Exclude<Chat, "time" | "date" | "where" | "me">, Record<Lang, string[]>> = {
  how: {
    en: ["I'm doing great, thank you. What can I do for you?", "Very well, thanks for asking. What shall we do?", "All good here. What do you need?"],
    es: ["Muy bien, gracias. ¿En qué te ayudo?", "Todo bien, gracias por preguntar. ¿Qué hacemos?", "De maravilla. ¿Qué necesitas?"],
  },
  who: {
    en: ["I'm the voice of this CRM. I open pages, fill in forms, and tell you your numbers. Just say what you need."],
    es: ["Soy la voz de este CRM. Abro páginas, lleno formularios y te digo tus números. Solo di lo que necesitas."],
  },
  name: {
    en: ["I have no name of my own. I'm the voice of this CRM, and I listen when you talk."],
    es: ["No tengo nombre propio. Soy la voz de este CRM, y te escucho cuando hablas."],
  },
  robot: {
    en: ["I'm a computer program, so I never need a coffee break. What can I do for you?"],
    es: ["Soy un programa de computadora, así que nunca necesito un café. ¿En qué te ayudo?"],
  },
  joke: {
    en: [
      "I know one about a roof, but it would go over your head.",
      "What did one wall say to the other? I'll meet you at the corner.",
      "I would tell you one about construction, but I'm still working on it.",
    ],
    es: ["¿Qué le dijo un techo a otro techo? Techo de menos.", "¿Qué le dijo una pared a otra? Nos vemos en la esquina.", "Te contaría uno de construcción, pero todavía lo estoy armando."],
  },
  kind: { en: ["Thank you, that is kind.", "Glad you like it.", "Thanks! What is next?"], es: ["Gracias, qué amable.", "Me alegra que te guste.", "¡Gracias! ¿Qué sigue?"] },
  love: { en: ["That is sweet. Let's stay good colleagues."], es: ["Qué lindo. Sigamos siendo buenos colegas."] },
  sorry: { en: ["No problem at all.", "Don't worry about it."], es: ["No pasa nada.", "No te preocupes."] },
  bad: {
    en: ["Sorry about that. Say it another way and I'll try again.", "I'm sorry. Try it in a few short words."],
    es: ["Perdón. Dilo de otra forma y lo intento otra vez.", "Lo siento. Prueba con pocas palabras."],
  },
  weather: {
    en: ["I can't see the weather from here. I do know your leads, jobs, money and calendar."],
    es: ["Desde aquí no veo el clima. Sí conozco tus prospectos, trabajos, dinero y calendario."],
  },
  wait: { en: ["Take your time.", "I'm here."], es: ["Tómate tu tiempo.", "Aquí estoy."] },
  back: { en: ["Welcome back. What shall we do?"], es: ["Qué bueno que volviste. ¿Qué hacemos?"] },
  speak: { en: ["English and Spanish. Just talk, I notice which one it is."], es: ["Inglés y español. Solo habla, yo me doy cuenta de cuál es."] },
};

const next = new Map<string, number>();
/** One wording after the other, always beginning with the first. */
export function inTurn(key: string, all: readonly string[]): string {
  const at = next.get(key) ?? 0;
  next.set(key, at + 1);
  return all[at % all.length]!;
}

/** "Where am I?" is answered with the page itself, in act.ts. */
export function chatLine(chat: Exclude<Chat, "where" | "me">, lang: Lang, now = new Date()): string {
  const place = lang === "es" ? "es-US" : "en-US";
  if (chat === "time") {
    const time = new Intl.DateTimeFormat("en-US", { hour: "numeric", minute: "2-digit" }).format(now);
    if (lang === "en") return `It's ${time}.`;
    const hour = now.getHours();
    const clock = time.replace(/\s?[AP]M$/, "");
    return `${/^1:/.test(clock) ? "Es la" : "Son las"} ${clock} ${hour < 12 ? "de la mañana" : hour < 19 ? "de la tarde" : "de la noche"}.`;
  }
  if (chat === "date") {
    const day = new Intl.DateTimeFormat(place, { weekday: "long", month: "long", day: "numeric" }).format(now);
    return lang === "es" ? `Hoy es ${day}.` : `Today is ${day}.`;
  }
  return inTurn(`${chat}${lang}`, LINES[chat][lang]);
}

/* ------------------------------------------------------------------ while the person waits */

const SOON = { en: ["Let me check.", "One second.", "Let me look."], es: ["Déjame ver.", "Un segundo.", "Voy a revisar."] };
const STILL = { en: ["Still on it, one more moment.", "Almost there."], es: ["Sigo en eso, un momento más.", "Ya casi."] };
export const soon = (lang: Lang) => inTurn(`soon${lang}`, SOON[lang]);
export const still = (lang: Lang) => inTurn(`still${lang}`, STILL[lang]);
const WAITING = new Set([SOON, STILL].flatMap((x) => [...x.en, ...x.es]).map(plain));
/** Exactly what the CRM says while it is looking something up. */
export const isWaiting = (said: string) => WAITING.has(plain(said));
