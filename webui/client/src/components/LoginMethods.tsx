import { KeyRound } from "lucide-react";
import { PasswordSettings } from "./PasswordSettings.js";
import { PasskeySettings } from "./PasskeySettings.js";
import type { Me } from "../types/index.js";

export function LoginMethods(props: {
  me: Me;
  fetchApi: (path: string, init?: RequestInit) => Promise<Response>;
  onSaved: () => void;
  readOnly?: boolean;
  isDiscordActivity?: boolean;
}) {
  return (
    <div className="panel login-methods">
      <h2>
        <KeyRound size={18} aria-hidden="true" /> <span className="gradient-text">Login methods</span>
      </h2>
      <PasswordSettings
        me={props.me}
        fetchApi={props.fetchApi}
        onSaved={props.onSaved}
        readOnly={props.readOnly}
      />
      <div className="login-method-divider" />
      <PasskeySettings
        fetchApi={props.fetchApi}
        readOnly={props.readOnly}
        isDiscordActivity={props.isDiscordActivity}
      />
    </div>
  );
}
