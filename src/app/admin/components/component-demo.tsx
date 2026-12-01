"use client";

import { Info, PanelRightOpen } from "lucide-react";
import { useState, type FormEvent } from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Progress } from "@/components/ui/progress";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Separator } from "@/components/ui/separator";
import { Sheet, SheetClose, SheetContent, SheetDescription, SheetFooter, SheetHeader, SheetTitle, SheetTrigger } from "@/components/ui/sheet";
import { Skeleton } from "@/components/ui/skeleton";
import { Table, TableBody, TableCaption, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Textarea } from "@/components/ui/textarea";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";

const exampleItems = [
  { name: "Launch brief", status: "Ready", owner: "Editorial" },
  { name: "Studio reel", status: "In review", owner: "Production" },
  { name: "Client interview", status: "Draft", owner: "Editorial" },
];

export default function ComponentDemo() {
  const [title, setTitle] = useState("");
  const [invalidTitle, setInvalidTitle] = useState(false);
  const [status, setStatus] = useState("");
  const [progress, setProgress] = useState(50);
  const [loadingPreview, setLoadingPreview] = useState(false);

  function saveExample(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const cleanedTitle = title.trim();
    setInvalidTitle(!cleanedTitle);
    setStatus(cleanedTitle ? `“${cleanedTitle}” passed validation.` : "");
    if (!cleanedTitle) event.currentTarget.querySelector("input")?.focus();
  }

  return (
    <TooltipProvider>
      <div className="maple-workspace min-w-0 space-y-6 rounded-xl border bg-background p-4 text-foreground sm:p-6 lg:p-8">
        <header className="flex flex-wrap items-start justify-between gap-4">
          <div className="space-y-2">
            <h1 className="text-2xl font-semibold tracking-tight sm:text-3xl">Components</h1>
            <p className="max-w-prose text-sm text-muted-foreground">
              Try the shared controls with sample data. Changes reset when you leave this page.
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <Dialog>
              <DialogTrigger asChild>
                <Button variant="outline">Open dialog</Button>
              </DialogTrigger>
              <DialogContent>
                <DialogHeader>
                  <DialogTitle>Confirm the sample draft</DialogTitle>
                  <DialogDescription>
                    Confirming displays a message on this page.
                  </DialogDescription>
                </DialogHeader>
                <DialogFooter>
                  <DialogClose asChild><Button variant="outline">Cancel</Button></DialogClose>
                  <DialogClose asChild>
                    <Button onClick={() => setStatus("Sample draft confirmed.")}>Confirm</Button>
                  </DialogClose>
                </DialogFooter>
              </DialogContent>
            </Dialog>
            <Sheet>
              <SheetTrigger asChild>
                <Button variant="outline"><PanelRightOpen aria-hidden="true" /> Open sheet</Button>
              </SheetTrigger>
              <SheetContent className="w-full sm:max-w-sm">
                <SheetHeader>
                  <SheetTitle>Sample item details</SheetTitle>
                  <SheetDescription>Launch brief is ready for the editorial team.</SheetDescription>
                </SheetHeader>
                <div className="px-4">
                  <Badge>Ready</Badge>
                </div>
                <SheetFooter>
                  <SheetClose asChild><Button variant="outline">Done</Button></SheetClose>
                </SheetFooter>
              </SheetContent>
            </Sheet>
          </div>
        </header>

        <Separator />

        <Tabs defaultValue="form" className="gap-4">
          <TabsList aria-label="Component examples">
            <TabsTrigger value="form">Form</TabsTrigger>
            <TabsTrigger value="work">Work items</TabsTrigger>
          </TabsList>
          <TabsContent value="form">
            <Card>
              <CardHeader>
                <CardTitle><h2>Editorial item</h2></CardTitle>
                <CardDescription>Validate a sample form and try the field states.</CardDescription>
              </CardHeader>
              <CardContent>
                <form className="max-w-xl space-y-5" onSubmit={saveExample} noValidate>
                  <div className="space-y-2">
                    <Label htmlFor="sample-title">Title</Label>
                    <Input
                      id="sample-title"
                      placeholder="Launch brief"
                      value={title}
                      required
                      onChange={(event) => {
                        setTitle(event.target.value);
                        setInvalidTitle(false);
                      }}
                      aria-invalid={invalidTitle || undefined}
                      aria-describedby={invalidTitle ? "sample-title-error" : undefined}
                    />
                    {invalidTitle && <p id="sample-title-error" className="text-sm text-destructive">Enter a title before validating the form.</p>}
                  </div>
                  <div className="space-y-2">
                    <Label htmlFor="sample-channel">Channel</Label>
                    <Select defaultValue="website">
                      <SelectTrigger id="sample-channel" className="w-full">
                        <SelectValue placeholder="Choose a channel" />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="website">Website</SelectItem>
                        <SelectItem value="newsletter">Newsletter</SelectItem>
                        <SelectItem value="social">Social</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                  <div className="space-y-2">
                    <Label htmlFor="sample-notes">Notes</Label>
                    <Textarea id="sample-notes" placeholder="Add a note for the reviewer" />
                  </div>
                  <Label className="w-fit">
                    <Checkbox />
                    Request a review
                  </Label>
                  <div className="flex flex-wrap gap-2">
                    <Button type="submit">Validate form</Button>
                    <Button type="button" variant="secondary" disabled>Publish</Button>
                  </div>
                </form>
              </CardContent>
            </Card>
          </TabsContent>
          <TabsContent value="work" className="min-w-0">
            <Card>
              <CardHeader>
                <CardTitle><h2>Review queue</h2></CardTitle>
                <CardDescription>Sample statuses, progress and table loading.</CardDescription>
              </CardHeader>
              <CardContent className="space-y-5">
                <div className="space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span id="sample-progress" className="text-sm font-medium">Review progress</span>
                    <span className="text-sm tabular-nums text-muted-foreground">{progress}%</span>
                  </div>
                  <Progress aria-labelledby="sample-progress" value={progress} />
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <Button size="sm" variant="secondary" onClick={() => setProgress((current) => current === 100 ? 0 : current + 25)}>
                    Update progress
                  </Button>
                  <Button size="sm" variant="outline" aria-pressed={loadingPreview} onClick={() => setLoadingPreview((current) => !current)}>
                    {loadingPreview ? "Show work items" : "Show loading state"}
                  </Button>
                  <Tooltip>
                    <TooltipTrigger asChild>
                      <Button size="icon-sm" variant="ghost" aria-label="About the sample data"><Info aria-hidden="true" /></Button>
                    </TooltipTrigger>
                    <TooltipContent sideOffset={4}>The review queue contains illustrative data.</TooltipContent>
                  </Tooltip>
                </div>
                {loadingPreview ? (
                  <div role="status" className="space-y-2">
                    <span className="sr-only">Loading work items</span>
                    {exampleItems.map(({ name }) => <Skeleton key={name} className="h-9 w-full" />)}
                  </div>
                ) : (
                  <Table>
                    <TableCaption>Example work items</TableCaption>
                    <TableHeader>
                      <TableRow>
                        <TableHead scope="col">Item</TableHead>
                        <TableHead scope="col">Status</TableHead>
                        <TableHead scope="col">Owner</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {exampleItems.map(({ name, status, owner }) => (
                        <TableRow key={name}>
                          <TableCell className="font-medium">{name}</TableCell>
                          <TableCell><Badge variant={status === "Ready" ? "default" : "secondary"}>{status}</Badge></TableCell>
                          <TableCell>{owner}</TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                )}
              </CardContent>
            </Card>
          </TabsContent>
        </Tabs>
        <div aria-live="polite" className="text-sm text-muted-foreground">{status}</div>
      </div>
    </TooltipProvider>
  );
}
