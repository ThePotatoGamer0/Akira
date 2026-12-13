import { useToast } from "../Toast.js";

export function InitTrigger(props: {
  fetchApi: (path: string, init?: RequestInit) => Promise<Response>;
}) {
  const toast = useToast();

  async function run() {
    const res = await props.fetchApi("/admin/init", { method: "POST" });
    const j = (await res.json()) as { message?: string; error?: string };
    toast(j.error ?? j.message ?? (res.ok ? "Queued." : "Failed to queue regeneration"), res.ok ? "success" : "error");
  }

  return (
    <div className="panel">
      <h3>Asset generation</h3>
      <p>This kicks off `npm run generate` on the server - it can take a long time.</p>
      <button type="button" onClick={() => void run()}>
        Regenerate card assets
      </button>
    </div>
  );
}
