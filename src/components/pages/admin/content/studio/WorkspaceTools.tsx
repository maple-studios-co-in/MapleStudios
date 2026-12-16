"use client";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { DirectionLab } from "./DirectionLab";
import { CreativeChecks } from "./CreativeChecks";
import { MediaLibrary } from "../MediaLibrary";
import type { StudioController } from "./useCarouselStudio";
import { surface, useEditorTheme } from "./editor-theme";
import { touchTargets } from "./types";
export function WorkspaceTools({
  s,
  inspect,
  onCloseAutoFocus,
}: {
  s: StudioController;
  inspect: (id: string) => void;
  onCloseAutoFocus: (event: Event) => void;
}) {
  const theme = useEditorTheme(),
    media = s.dialog === "media";
  const direction = s.dialog === "direction";
  const open = direction || media || s.dialog === "checks";
  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (!next) s.setDialog(null);
      }}
    >
      <DialogContent
        style={surface(theme)}
        onCloseAutoFocus={onCloseAutoFocus}
        className={
          "maple-workspace maple-studio max-h-[90dvh] overflow-y-auto rounded-2xl bg-background p-5 text-foreground sm:p-7 " +
          (direction ? "sm:max-w-5xl " : media ? "sm:max-w-4xl " : "sm:max-w-2xl ") +
          touchTargets
        }
      >
        <DialogHeader className="pr-6 text-left">
          <DialogTitle>{direction ? "Art direction" : media ? "Project images" : "Creative review"}</DialogTitle>
          <DialogDescription>
            {direction
              ? "Compare the same draft in three styles. Your photos and words stay editable."
              : media
                ? "Pick an image for slide " + (s.index + 1) + ". The rest of the deck stays as it is."
                : "Local checks cover text, layout and consistency. Approval stays with your team."}
          </DialogDescription>
        </DialogHeader>
        {direction && s.studio?.capabilities.export && s.editable && <DirectionLab key={s.item.id} s={s} />}
        {media && s.studio?.capabilities.export && s.slide && !s.slide.locked && s.editable && (
          <MediaLibrary
            key={s.item.id + s.slide.id}
            projectId={s.projectId}
            targetId={s.item.id}
            onUse={(asset) => {
              s.addProduct(asset);
              s.changeSlide(s.slide!.id, { assetId: asset.id });
              s.setDialog(null);
            }}
          />
        )}
        {s.dialog === "checks" && (
          <CreativeChecks
            s={s}
            inspect={(id) => {
              s.setDialog(null);
              inspect(id);
            }}
          />
        )}
      </DialogContent>
    </Dialog>
  );
}
