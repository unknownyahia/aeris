import { find } from "@/server/find";

export const GET = (request: Request) => find(request);
