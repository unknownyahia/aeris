"use client";
import { Button } from "@/ui";

export const PrintButton = ({ children }: { children: string }) => (
  <Button icon="print" onClick={() => window.print()}>
    {children}
  </Button>
);
