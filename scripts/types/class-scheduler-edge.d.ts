// Local TypeScript checks resolve Edge npm imports to the installed equivalents.
declare module "npm:@supabase/supabase-js@2.117.3" {
  export { createClient } from "@supabase/supabase-js";
}
declare module "npm:googleapis@150.0.1" {
  export { google } from "googleapis";
}
declare namespace Deno {
  function serve(handler: (request: Request) => Response | Promise<Response>): unknown;
  namespace env {
    function get(name: string): string | undefined;
  }
}
