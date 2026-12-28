/**
 * Voice commands: names people really have, in the United States and in Latin America. Browsers offer
 * several hearings of a name ("Marry", "Mary"): the one that is a name wins. And a few words that
 * browsers write for a name.
 */
import { plain, soundsLike, toWords, type Word } from "./words";

const FIRST =
  "aaron abel abigail abraham adam adan adolfo adrian adriana agustin aida alan albert alberto alejandra alejandro alex alexander alexandra alexis alfonso alfredo alice alicia allen allison alma alvaro amanda amber amy ana andrea andres andrew andy angel angela angelica angie anita ann anna anne anthony antonio april ariana ariel armando arthur arturo ashley asir audrey aurora austin barbara beatriz belen ben benito benjamin bernardo beth betty beverly bianca blanca bob bobby bonnie brandon brenda brian brittany bruce bruno bryan caleb camila carl carla carlos carmen carol carolina caroline carolyn catalina catherine cecilia cesar charles charlie cheryl chris christian christina christine christopher cindy claudia connie consuelo courtney craig cristian cristina crystal cynthia daisy dale dan daniel daniela danielle danny darlene dave david dawn deborah debra denise dennis diana diane diego dolores domingo don donald donna doris dorothy douglas dylan earl eddie edgar eduardo edward edwin elena eli elias elizabeth ellen elsa emilio emily emma enrique eric erica erick erik erika ernesto ernest esteban esther ethan eugene eva evan evelyn fabian fatima federico felipe felix fernanda fernando fidel florence frances francisco frank fred freddy gabriel gabriela gary george gerald gerardo gilbert gilberto gina gladys gloria gonzalo grace graciela greg gregory guadalupe guillermo gustavo hannah harold harry heather hector helen henry herman hilda howard hugo ian ignacio irene iris isaac isabel isabella ismael israel ivan jack jackie jackson jacob jacqueline jaime james jamie jane janet janice jared jasmine jason javier jay jean jeff jeffrey jennifer jenny jeremy jerry jesse jessica jesus jill jim jimmy joan joann joaquin joe joel john johnny jon jonathan jordan jorge jose joseph joshua joyce juan juana juanita judith judy julia julian juliana julie julio justin karen karina karl karla kate katherine kathleen kathy katie keith kelly ken kenneth kevin kim kimberly kyle larry laura lauren lawrence leah lee leo leonard leonardo leticia liam lilian liliana lillian linda lisa logan lois lorena lorenzo louis louise lourdes lucas lucia luis luisa luke luz lydia lynn madison manuel marcela marcia marco marcos marcus margaret margarita maria mariana marie marilyn mario marisol mark marlene marta martha martin marvin mary mateo mathew matt matthew maureen mauricio max maya megan melanie melissa mercedes michael micheal michelle miguel mike mildred milton miranda miriam mohammad monica morgan mugdho nancy natalia natalie nathan nelson nicholas nick nicolas nicole noah noel noelia nora norma norman octavio olga oliver olivia omar orlando oscar pablo pam pamela patricia patrick patty paul paula pauline pedro peggy perla peter philip phillip phyllis rachel rafael ralph ramiro ramon randall randy raquel raul ray raymond rebeca rebecca regina renata rene ricardo richard rick ricky rita robert roberta roberto robin rocio rodolfo rodney rodrigo roger rogelio roland rolando roman ron ronald rosa rosario rose rosemary roy ruben russell ruth ryan sally salvador sam samantha samuel sandra santiago santos sara sarah saul scott sean sebastian sergio shannon sharon shawn sheila shirley silvia simon sofia sonia sophia stacy stanley stella stephanie stephen steve steven sue susan susana sylvia tamara tania tara ted teresa terry theodore theresa thomas tiffany tim timothy tina todd tom tomas tommy toni tony tracy travis tyler valentina valeria valerie vanessa vera veronica vicente victor victoria vincent viola violet virginia vivian walter wanda wayne wendy wilfredo william willie xavier ximena yolanda zachary zoe";
const LAST =
  "acevedo acosta adams aguilar aguirre alexander allen alonso alvarado alvarez anderson andrade aponte arias avila ayala baez bailey baker barnes barrera bautista bell beltran benitez bennett bermudez blanco bonilla bravo brooks brown bryant butler cabrera caldera calderon camacho campbell campos cardenas cardona carrasco carrillo carter castaneda castillo castro cervantes chavez clark cole coleman collins colon contreras cook cooper cordero cordova coronado correa cortes cortez cox crespo cruz davis delgado diaz diez dominguez duarte duran edwards escobar espinosa espinoza esquivel estrada evans fernandez figueroa flores foster franco fuentes gallegos garcia garza gibson gil gomez gonzales gonzalez gray green griffin guerra guerrero gutierrez guzman hall harris hayes henderson henry hernandez herrera hill howard hughes ibarra jackson james jenkins jimenez johnson jones juarez kelly king lara lee leon lewis long lopez lozano lucero lugo luna machado macias mahmud maldonado marin marquez martin martinez mata maxwell medina mejia melendez mendez mendoza mercado meza miller miranda mitchell molina montes montoya mora morales moreno morgan morris munoz murillo murphy myers navarro nelson nguyen nieves nunez ocampo ochoa olivares orozco ortega ortiz osorio pacheco padilla palacios parker parra patterson pena peralta perez perry peterson phillips pineda ponce powell price quintero ramirez ramos reed reyes reynolds richardson rios rivas rivera roberts robinson robles rocha rodriguez rogers rojas roman romero rosales rosario ross rubio ruiz russell salas salazar salinas sanchez sanders sandoval santana santiago santos scott sepulveda serrano sierra silva simmons siraj smith solano solis soto stewart suarez sullivan taylor thomas thompson torres trejo trevino trujillo turner valdez valencia valenzuela vargas vasquez vazquez vega velasco velasquez velez villa villanueva villarreal walker ward washington watson white williams wilson wood wright yanez young zamora zapata zuniga";
let all: Set<string> | null = null;
const known = () => (all ??= new Set(`${FIRST} ${LAST}`.split(" ")));
/** Names this CRM knows: the people who work there. */
let own = new Set<string>();
export const knowNames = (names: string[]) => void (own = new Set(names.flatMap((n) => toWords(n).map((w) => w.n)).filter((w) => w.length > 2)));

/** How many of these words are names. */
export const nameWords = (list: Word[]) => list.reduce((sum, w) => sum + (own.has(w.n) ? 1.1 : known().has(w.n) ? 1 : 0), 0);

/** Nothing but names: "Madison", "Maria Lopez". */
export const isName = (list: Word[]) => list.every((w) => own.has(w.n) || known().has(w.n));

/** Words that are no names, but written for one. */
const MEANT: Record<string, string> = Object.fromEntries(
  "Harold=herald;Juan=one,won,wan,huan;Jose=hose,hosay,hozay;Jesus=hey zeus,heysus;Mary=marry;Jaime=high me;Jorge=hor hey,horhe;Javier=have yer;Miguel=me gale;Luis=loo ease;Perez=pears;Gomez=go mez;Diaz=the as;Ortiz=or tease;Munoz=moon yos;Martinez=martin ez;Gonzalez=gone solace;Rodriguez=road riggs;Hernandez=her nandez;Ramirez=ram ears;Neil=kneel;Maria=my area,malaria,mariah;Madison=medicine,medicines,maddison,madisen,med ison"
    .split(";")
    .flatMap((l) => {
      const [name, from] = l.split("=");
      return from!.split(",").map((f) => [plain(f), name!]);
    }),
);
/** For the boxes "first name", "last name" and "name": "Marry Lopes" → "Mary Lopez". */
export function asNames(value: Word[]): Word[] {
  const out: Word[] = [];
  for (let i = 0; i < value.length;) {
    const w = value[i]!;
    const two = value[i + 1] && MEANT[`${w.n} ${value[i + 1]!.n}`];
    // "One" is a number as well: only short it is Juan.
    const one = /^(one|won|wan)$/.test(w.n) && value.length > 2 ? undefined : MEANT[w.n];
    // One letter off from somebody who works here.
    const near =
      w.n.length > 5 && !known().has(w.n) && !own.has(w.n) ? [...own].find((x) => x[0] === w.n[0] && x.length === w.n.length && [...x].filter((c, k) => c !== w.n[k]).length === 1) : undefined;
    const name = two || one || (near && near.charAt(0).toUpperCase() + near.slice(1));
    if (name) out.push(...toWords(name));
    else out.push(w);
    i += two ? 2 : 1;
  }
  return out;
}

/** The name of somebody who works here, also when it was heard a little wrong: "medicine" → "madison". Null: nobody's. */
export function teamName(name: string[]): string[] | null {
  const out = asNames(name.map((n) => ({ o: n, n }))).map(({ n }) => {
    if (own.has(n)) return n;
    const [best] = [...own].map((x) => ({ x, s: soundsLike([n], [x]) })).sort((a, b) => b.s - a.s);
    return best && best.s >= 0.8 ? best.x : "";
  });
  return out.length && out.every(Boolean) ? out : null;
}

/** An e-mail address mostly has the person's name in it: "marry lopes at gmail" next to "Mary Lopez". */
export function mailNames(value: Word[], names: Word[]): Word[] {
  const skeleton = (w: string) =>
    w
      .replace(/h/g, "")
      .replace(/[aeiouy]/g, "")
      .replace(/[ckq]/g, "k")
      .replace(/[pbv]/g, "b")
      .replace(/[sz]/g, "s")
      .replace(/(.)\1+/g, "$1");
  return value.map((w) => {
    if (w.n.length < 4 || /[@.\d]/.test(w.n) || own.has(w.n) || known().has(w.n) || names.some((x) => x.n === w.n)) return w;
    const hit = names.find((x) => x.n.length > 3 && x.n[0] === w.n[0] && Math.abs(x.n.length - w.n.length) <= 2 && skeleton(x.n) === skeleton(w.n));
    return hit ?? w;
  });
}
