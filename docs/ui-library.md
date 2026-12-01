# Workspace UI library

Open the signed-in `/admin/components` page to try the controls with sample data. It demonstrates validation, disabled actions, keyboard tabs and selection, dialogs and sheets with focus restoration, review progress, and table loading.

The components in `src/components/ui` are owned copies of the shadcn/ui New York v4 Radix registry files. Their upstream MIT license is in that directory. The neutral theme and Geist Sans apply within `.maple-workspace` and the shared portal surfaces. The bundled font has its OFL license in `public/fonts`. [shadcn/ui docs](https://ui.shadcn.com/docs) · [Theming](https://ui.shadcn.com/docs/theming) · [Component registry](https://ui.shadcn.com/r/styles/new-york-v4/button.json) · [Geist](https://vercel.com/font)

Import directly from the component file. The standard shadcn variants, slots and Radix props are available. Overlay content and Select and Tooltip menus carry their own workspace theme. Radix handles Escape, keyboard navigation, and focus management. Give each dialog or sheet a title and description and label form fields and icon-only buttons.

~~~tsx
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

export function TitleField() {
  return (
    <form className="maple-workspace grid gap-3 bg-background text-foreground">
      <div className="grid gap-2">
        <Label htmlFor="title">Title</Label>
        <Input id="title" name="title" required />
      </div>
      <Button type="submit">Save</Button>
    </form>
  );
}
~~~

Available files are `button`, `input`, `textarea`, `label`, `badge`, `card`, `tabs`, `dialog`, `sheet`, `select`, `checkbox`, `progress`, `separator`, `table`, `tooltip`, and `skeleton`. Use a `TooltipProvider` around tooltip consumers.

When adding an upstream component, review its registry source and import paths, install its declared dependencies, and apply `.maple-workspace` to any content portaled to the document body. The app's semantic colors and radius overrides are scoped in `src/app/globals.css`. Progress also forwards the current value to Radix for assistive technology and scales the indicator relative to its maximum.
