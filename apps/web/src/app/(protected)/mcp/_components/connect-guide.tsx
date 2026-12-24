"use client";

import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  CLIENTS,
  CodeBlock,
  CopyButton,
  KEY_PLACEHOLDER,
  clientConfig,
  mcpEndpoint,
} from "./mcp-shared";

/** Endpoint plus per-client setup. With `apiKey` the snippets are ready to paste; otherwise they carry a placeholder. */
export function ConnectGuide({ apiKey }: { apiKey?: string }) {
  const endpoint = mcpEndpoint();
  const key = apiKey ?? KEY_PLACEHOLDER;

  return (
    <div className="flex min-w-0 flex-col gap-4">
      <div className="flex flex-col gap-1.5">
        <span
          className="text-muted-foreground text-xs font-medium"
          id="mcp-endpoint-label"
        >
          Server URL
        </span>
        <div className="flex min-w-0 items-center gap-2">
          <code
            className="bg-muted/40 min-w-0 flex-1 truncate rounded-lg border px-3 py-2 font-mono text-xs"
            aria-labelledby="mcp-endpoint-label"
            title={endpoint}
          >
            {endpoint}
          </code>
          <CopyButton value={endpoint} />
        </div>
      </div>

      <Tabs defaultValue="claude-code" className="min-w-0 gap-3">
        <TabsList className="w-full sm:w-auto">
          {CLIENTS.map((c) => (
            <TabsTrigger key={c.id} value={c.id} className="text-xs sm:text-sm">
              {c.label}
            </TabsTrigger>
          ))}
        </TabsList>
        {CLIENTS.map((c) => (
          <TabsContent
            key={c.id}
            value={c.id}
            className="flex min-w-0 flex-col gap-2"
          >
            <p className="text-muted-foreground text-xs">{c.hint}</p>
            <CodeBlock
              code={clientConfig(c.id, key, endpoint)}
              label={`${c.label} setup`}
            />
          </TabsContent>
        ))}
      </Tabs>

      {!apiKey ? (
        <p className="text-muted-foreground text-xs">
          Replace <code className="font-mono">{KEY_PLACEHOLDER}</code> with a
          key from this page. Every key sends it as{" "}
          <code className="font-mono">Authorization: Bearer …</code>.
        </p>
      ) : null}
    </div>
  );
}
