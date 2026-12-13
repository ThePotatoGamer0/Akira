import { useEffect, useState } from "react";
import type { ShopItem } from "../../types/index.js";
import { useToast } from "../Toast.js";

export function ShopPanel(props: {
  fetchApi: (path: string, init?: RequestInit) => Promise<Response>;
  liveRev?: number;
  onBought?: () => void;
  onSettled?: (state: "ok" | "down") => void;
}) {
  const toast = useToast();
  const [items, setItems] = useState<ShopItem[] | null>(null);
  const [down, setDown] = useState(false);

  useEffect(() => {
    void (async () => {
      const res = await props.fetchApi("/economy/shop");
      if (res.ok) {
        const j = (await res.json()) as { items: ShopItem[] };
        setItems(j.items);
        setDown(false);
        props.onSettled?.("ok");
        return;
      }
      setDown(true);
      props.onSettled?.("down");
    })();
  }, [props.fetchApi, props.liveRev]);

  async function buy(id: string) {
    const res = await props.fetchApi("/economy/shop/buy", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ itemId: id }),
    });
    const j = (await res.json()) as { error?: string; name?: string; seriesName?: string | null };
    if (!res.ok) {
      toast(j.error ?? "Could not purchase", "error");
      return;
    }
    const series = j.seriesName ? ` ${j.seriesName} stays locked.` : "";
    toast(`Bought ${j.name}.${series}`, "success");
    props.onBought?.();
  }

  if (down || items === null) return null;

  return (
    <div className="panel">
      <h3>Shop</h3>
      <div className="shop-grid">
        {items.map((item) => (
          <article key={item.id} className="shop-card">
            <h4>{item.name}</h4>
            <p>{item.description}</p>
            <p className="shop-card__meta">
              {item.durationHours} hours · {item.priceBits.toLocaleString()} bits
            </p>
            <button type="button" onClick={() => void buy(item.id)}>
              Buy
            </button>
          </article>
        ))}
      </div>
    </div>
  );
}
