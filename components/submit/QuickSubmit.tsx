"use client";

import Review, { type Preview } from "./Review";
import { useState, useRef } from "react";
import { Camera, Loader, CheckCircle, AlertCircle } from "lucide-react";

type State = "idle" | "submitting" | "success" | "duplicate" | "error";

export default function QuickSubmit() {
  const [preview, setPreview] = useState<Preview | null>(null);
  const [imageFile, setImageFile] = useState<File | null>(null);
  const [imagePreview, setImagePreview] = useState<string | null>(null);
  const [draft, setDraft] = useState<{
    title: string;
    dateRaw: string;
    timeRaw: string;
    venueName: string;
    venueAddress: string;
    description?: string;
    tags?: string[];
    price?: string;
    isFree?: boolean;
  } | null>(null);
  const [note, setNote] = useState("");
  const [state, setState] = useState<State>("idle");
  const [resultMessage, setResultMessage] = useState("");
  const [resultTitle, setResultTitle] = useState("");
  const fileRef = useRef<HTMLInputElement>(null);

  function handleImageChange(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setDraft(null);
    setPreview(null);
    setImageFile(file);
    setImagePreview(URL.createObjectURL(file));
    setState("idle");
    setResultMessage("");
  }

  function reset() {
    setDraft(null);
    setPreview(null);
    setImageFile(null);
    setImagePreview(null);
    setNote("");
    setState("idle");
    setResultMessage("");
    setResultTitle("");
    if (fileRef.current) fileRef.current.value = "";
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!imageFile) return;

    setState("submitting");
    try {
      let details = draft;
      if (!details) {
        const fd = new FormData();
        fd.append("image", imageFile);
        fd.append("caption", note);
        const extracted = await fetch("/api/submit/extract", { method: "POST", body: fd });
        const data = await extracted.json();
        if (!extracted.ok) throw new Error();
        details = {
          title: data.title ?? "",
          dateRaw: data.dateRaw ?? "",
          timeRaw: data.timeRaw ?? "",
          venueName: data.venueName ?? "",
          venueAddress: data.venueAddress ?? "",
          description: data.description,
          tags: data.tags,
          price: data.price,
          isFree: data.isFree,
        };
        setDraft(details);
      }
      const res = await fetch("/api/submit", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...details, previewOnly: !preview, submitterNote: note }),
      });
      const data = await res.json();
      if (!res.ok) {
        setState("error");
        setResultMessage(data.error ?? "Something went wrong. Try the full form below.");
      } else if (!preview) {
        setPreview(data);
        setState("idle");
      } else if (data.duplicate) {
        setState("duplicate");
        setResultMessage("This event is already in the system.");
      } else {
        setState("success");
        setResultTitle(details.title);
      }
    } catch {
      setState("error");
      setResultMessage("Something went wrong. Try the full form below.");
    }
  }

  if (state === "success") {
    return (
      <div className="flex flex-col items-start gap-4">
        <div className="flex items-start gap-3 p-4 rounded-2xl bg-[#4ade80]/10 text-[#4ade80] w-full">
          <CheckCircle size={18} className="shrink-0 mt-0.5" />
          <div className="flex flex-col gap-0.5">
            <span className="font-body text-sm font-semibold">Event submitted</span>
            {resultTitle && <span className="font-body text-sm opacity-80">{resultTitle}</span>}
          </div>
        </div>
        <button
          type="button"
          onClick={reset}
          className="font-body text-sm text-on-surface-variant hover:text-on-surface transition-colors"
        >
          Submit another
        </button>
      </div>
    );
  }

  return (
    <form onChange={() => setPreview(null)} onSubmit={handleSubmit} className="flex flex-col gap-4">
      {/* Upload area */}
      <div
        onClick={() => fileRef.current?.click()}
        className={`relative rounded-2xl cursor-pointer transition-colors overflow-hidden ${
          imagePreview ? "bg-surface-container-low" : "bg-surface-container-low hover:bg-surface-container"
        }`}
      >
        {imagePreview ? (
          <img
            src={imagePreview}
            alt="Flyer preview"
            className="w-full max-h-80 object-contain rounded-2xl"
          />
        ) : (
          <div className="flex flex-col items-center justify-center gap-3 py-12 px-6">
            <div className="w-12 h-12 rounded-full bg-surface-container-high flex items-center justify-center">
              <Camera size={22} className="text-on-surface-variant" />
            </div>
            <div className="text-center">
              <p className="font-body text-sm text-on-surface">Snap a photo of a flyer</p>
              <p className="font-body text-xs text-on-surface-variant mt-0.5">
                We'll read the details and add it to the calendar
              </p>
            </div>
          </div>
        )}
        <input
          ref={fileRef}
          type="file"
          accept="image/*"
          capture="environment"
          className="hidden"
          onChange={handleImageChange}
        />
      </div>

      {/* Note field — only shown after image selected */}
      {imagePreview && (
        <textarea
          value={note}
          onChange={(e) => setNote(e.target.value)}
          placeholder="Anything to add? (optional)"
          rows={2}
          className="w-full bg-surface-container-low text-on-surface text-sm px-4 py-2.5 rounded-xl outline-none focus:bg-surface-container placeholder:text-on-surface-variant font-body transition-colors resize-none"
        />
      )}

      {draft && (
        <div className="grid gap-3">
          {(["title", "dateRaw", "timeRaw", "venueName", "venueAddress"] as const).map((field, i) => (
            <label className="text-sm" key={field}>
              {["Title", "Date", "Time (Pacific)", "Venue", "Address"][i]}
              <input
                className="w-full block bg-surface-container rounded p-2"
                value={draft[field]}
                onChange={(e) => {
                  setPreview(null);
                  setDraft({ ...draft, [field]: e.target.value });
                }}
              />
            </label>
          ))}
          <div className="flex gap-2">
            <button
              type="button"
              className="chip"
              onClick={() => {
                setDraft({ ...draft, timeRaw: "" });
                setPreview(null);
              }}
            >
              Time unknown
            </button>
            <button
              type="button"
              className="chip"
              onClick={() => {
                setDraft({ ...draft, venueName: "Private location", venueAddress: "" });
                setPreview(null);
              }}
            >
              Private location
            </button>
          </div>
          {preview && (
            <Review
              preview={preview}
              title={draft.title}
              venue={draft.venueName}
              address={draft.venueAddress}
            />
          )}
        </div>
      )}
      {(state === "error" || state === "duplicate") && (
        <div
          className={`flex items-start gap-2.5 p-3.5 rounded-xl font-body text-sm ${
            state === "duplicate" ? "bg-[#f59e0b]/10 text-[#f59e0b]" : "bg-[#ef4444]/10 text-[#ef4444]"
          }`}
        >
          <AlertCircle size={15} className="shrink-0 mt-0.5" />
          <span>
            {resultMessage}
            {state === "error" && (
              <>
                {" "}
                <a href="#full-form" className="underline">
                  Try the full form
                </a>
                .
              </>
            )}
          </span>
        </div>
      )}

      {/* Submit button */}
      <button
        type="submit"
        disabled={!imageFile || state === "submitting"}
        className="font-body text-sm font-semibold px-6 py-3 rounded-full bg-on-surface text-surface hover:opacity-90 transition-opacity disabled:opacity-40 self-start flex items-center gap-2"
      >
        {state === "submitting" ? (
          <>
            <Loader size={14} className="animate-spin" />
            Reading your flyer...
          </>
        ) : preview ? (
          "Confirm and submit"
        ) : (
          "Review flyer"
        )}
      </button>
    </form>
  );
}
