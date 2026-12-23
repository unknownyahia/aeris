import { database } from "./database";
import { Sessions } from "./sessions";
import { leave, renew } from "./sign-in-service";

let all: Sessions | undefined;
/** The sessions of this website. */
export const sessions = (): Sessions => (all ??= new Sessions(database(), { renew, leave }));
