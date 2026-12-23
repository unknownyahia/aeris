import type { StoredFile } from "@/api/types";

/** The address of a file. `small` is for lists, and only photos have it. */
export const fileAddress = (id: string, small = false) => `/files/${id}${small ? "?size=small" : ""}`;
export const isPhoto = (file: Pick<StoredFile, "mediaType">) => file.mediaType.startsWith("image/");
