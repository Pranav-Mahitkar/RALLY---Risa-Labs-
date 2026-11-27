"use client";
import { useState } from "react";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui";
export function DataTabs({ tabs, initial }: { tabs: { id: string; label: string; content: React.ReactNode }[]; initial?: string }) {
  const [v, setV] = useState(initial ?? tabs[0].id);
  return (
    <Tabs value={v} onValueChange={(x) => { setV(x); window.history.replaceState(null, "", `?tab=${x}`); }}>
      <TabsList className="flex-wrap">{tabs.map((t) => <TabsTrigger key={t.id} value={t.id}>{t.label}</TabsTrigger>)}</TabsList>
      {tabs.map((t) => <TabsContent key={t.id} value={t.id} className="mt-4 flex flex-col gap-4">{t.content}</TabsContent>)}
    </Tabs>
  );
}
