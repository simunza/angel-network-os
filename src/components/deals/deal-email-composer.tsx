"use client";

import {
  useCallback,
  useId,
  useRef,
  useState,
  useTransition,
  type FormEvent,
} from "react";
import { useRouter } from "next/navigation";
import { Mail } from "lucide-react";
import {
  prepareDealEmailAction,
  sendDealEmailAction,
} from "@/app/deals/actions";
import type { DealEmailTemplateKey } from "@/lib/deals/email";
import { buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";

interface DealEmailComposerProps {
  dealId: string;
  recipientEmail: string;
  allowedTemplates: DealEmailTemplateKey[];
  initialPrepared: {
    templateKey: DealEmailTemplateKey;
    subject: string;
    body: string;
  } | null;
  templateLabels: Record<DealEmailTemplateKey, string>;
  labels: {
    openButton: string;
    closeButton: string;
    toLabel: string;
    repliesNotice: string;
    templateLabel: string;
    chooseTemplate: string;
    loadingTemplate: string;
    subjectLabel: string;
    bodyLabel: string;
    sendButton: string;
    sendingButton: string;
    connectionError: string;
    sendConnectionError: string;
  };
}

interface CommittedDraft {
  templateKey: string;
  subject: string;
  body: string;
  messageId: string;
}

export function DealEmailComposer({
  dealId,
  recipientEmail,
  allowedTemplates,
  initialPrepared,
  templateLabels,
  labels,
}: DealEmailComposerProps) {
  const router = useRouter();
  const templateSelectId = useId();
  const subjectInputId = useId();
  const bodyTextareaId = useId();

  const [open, setOpen] = useState(Boolean(initialPrepared));
  const [selectedTemplate, setSelectedTemplate] = useState<string>(
    initialPrepared?.templateKey ?? ""
  );
  const [messageId, setMessageId] = useState<string>(() => crypto.randomUUID());
  const [subject, setSubject] = useState(initialPrepared?.subject ?? "");
  const [body, setBody] = useState(initialPrepared?.body ?? "");
  const [loadingTemplate, setLoadingTemplate] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const [awaitingSendConfirmation, setAwaitingSendConfirmation] =
    useState(false);
  const [isSending, startSending] = useTransition();

  const loadSeqRef = useRef(0);
  const lastCommittedRef = useRef<CommittedDraft>({
    templateKey: initialPrepared?.templateKey ?? "",
    subject: initialPrepared?.subject ?? "",
    body: initialPrepared?.body ?? "",
    messageId,
  });

  const updateDraftSubject = useCallback((nextSubject: string) => {
    setSubject(nextSubject);
    lastCommittedRef.current = {
      ...lastCommittedRef.current,
      subject: nextSubject,
    };
  }, []);

  const updateDraftBody = useCallback((nextBody: string) => {
    setBody(nextBody);
    lastCommittedRef.current = {
      ...lastCommittedRef.current,
      body: nextBody,
    };
  }, []);

  const loadTemplate = useCallback(
    async (templateKey: string) => {
      if (awaitingSendConfirmation) return;
      const seq = ++loadSeqRef.current;
      setSelectedTemplate(templateKey);
      setError(null);
      setSuccess(null);

      if (!templateKey) {
        const nextMsgId = crypto.randomUUID();
        lastCommittedRef.current = {
          templateKey: "",
          subject: "",
          body: "",
          messageId: nextMsgId,
        };
        setSubject("");
        setBody("");
        setMessageId(nextMsgId);
        setLoadingTemplate(false);
        return;
      }

      setLoadingTemplate(true);
      try {
        const res = await prepareDealEmailAction(dealId, templateKey);
        if (seq !== loadSeqRef.current) return;

        if (res.ok && res.subject !== undefined && res.body !== undefined) {
          const nextMsgId = crypto.randomUUID();
          lastCommittedRef.current = {
            templateKey,
            subject: res.subject,
            body: res.body,
            messageId: nextMsgId,
          };
          setSelectedTemplate(templateKey);
          setSubject(res.subject);
          setBody(res.body);
          setMessageId(nextMsgId);
          setError(null);
        } else {
          const prev = lastCommittedRef.current;
          setSelectedTemplate(prev.templateKey);
          setSubject(prev.subject);
          setBody(prev.body);
          setMessageId(prev.messageId);
          setError(res.error ?? labels.connectionError);
        }
      } catch {
        if (seq !== loadSeqRef.current) return;
        const prev = lastCommittedRef.current;
        setSelectedTemplate(prev.templateKey);
        setSubject(prev.subject);
        setBody(prev.body);
        setMessageId(prev.messageId);
        setError(labels.connectionError);
      } finally {
        if (seq === loadSeqRef.current) {
          setLoadingTemplate(false);
        }
      }
    },
    [awaitingSendConfirmation, dealId, labels.connectionError]
  );

  function handleOpen() {
    setOpen(true);
    setError(null);
    setSuccess(null);
    if (!selectedTemplate && allowedTemplates.length === 1) {
      void loadTemplate(allowedTemplates[0]);
    }
  }

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    setSuccess(null);
    const formData = new FormData(event.currentTarget);

    startSending(async () => {
      try {
        const res = await sendDealEmailAction(null, formData);
        if (res.ok && res.delivered) {
          const nextMsgId = crypto.randomUUID();
          lastCommittedRef.current = {
            templateKey: "",
            subject: "",
            body: "",
            messageId: nextMsgId,
          };
          setAwaitingSendConfirmation(false);
          setSuccess(res.message ?? null);
          setError(null);
          setSelectedTemplate("");
          setSubject("");
          setBody("");
          setMessageId(nextMsgId);
          router.replace(`/deals/${dealId}`);
        } else if (res.status === "failed") {
          const nextMsgId = crypto.randomUUID();
          lastCommittedRef.current = {
            ...lastCommittedRef.current,
            messageId: nextMsgId,
          };
          setAwaitingSendConfirmation(false);
          setError(res.error ?? null);
          setMessageId(nextMsgId);
        } else if (res.status === "queued") {
          // Still queued on the server: keep the same messageId and keep the
          // fields read-only so the user can't edit before confirmation.
          setAwaitingSendConfirmation(true);
          setError(res.error ?? null);
        } else {
          // Validation or permission error before queueing: allow editing again.
          setAwaitingSendConfirmation(false);
          setError(res.error ?? null);
        }
      } catch {
        // Reply may have been lost after the server sent the email: keep the
        // same messageId and lock the fields until a retry gets a server answer.
        setAwaitingSendConfirmation(true);
        setError(labels.sendConnectionError);
      }
    });
  }

  if (!open) {
    return (
      <div className="flex flex-col items-start gap-2">
        <button
          type="button"
          onClick={handleOpen}
          className={cn(
            buttonVariants({ variant: "outline", size: "default" }),
            "min-h-9 cursor-pointer gap-2 px-3"
          )}
        >
          <Mail className="size-4" aria-hidden="true" />
          <span>{labels.openButton}</span>
        </button>
        {success ? (
          <p role="status" className="text-xs font-medium text-muted-foreground">
            {success}
          </p>
        ) : null}
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-start justify-between gap-2 rounded-lg border border-border bg-muted/40 p-3 text-sm">
        <div className="space-y-0.5">
          <p>
            <span className="font-medium text-muted-foreground">
              {labels.toLabel}:{" "}
            </span>
            <span className="break-all font-medium text-foreground">
              {recipientEmail}
            </span>
          </p>
          <p className="text-xs text-muted-foreground">{labels.repliesNotice}</p>
        </div>
        <button
          type="button"
          onClick={() => setOpen(false)}
          className={cn(
            buttonVariants({ variant: "ghost", size: "sm" }),
            "h-8 cursor-pointer px-2.5"
          )}
        >
          {labels.closeButton}
        </button>
      </div>

      <form onSubmit={handleSubmit} className="flex flex-col gap-4">
        <input type="hidden" name="dealId" value={dealId} />
        <input type="hidden" name="messageId" value={messageId} />
        {awaitingSendConfirmation ? (
          <input type="hidden" name="templateKey" value={selectedTemplate} />
        ) : null}

        <div className="flex flex-col gap-1.5">
          <label
            htmlFor={templateSelectId}
            className="text-xs font-medium text-muted-foreground"
          >
            {labels.templateLabel}
          </label>
          <select
            id={templateSelectId}
            name={awaitingSendConfirmation ? undefined : "templateKey"}
            value={selectedTemplate}
            onChange={(e) => void loadTemplate(e.target.value)}
            disabled={awaitingSendConfirmation}
            required
            className="h-9 w-full rounded-lg border border-input bg-background px-2.5 py-1 text-sm text-foreground outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 disabled:cursor-not-allowed disabled:bg-muted/50 disabled:text-muted-foreground"
          >
            <option value="">{labels.chooseTemplate}</option>
            {allowedTemplates.map((key) => (
              <option key={key} value={key}>
                {templateLabels[key]}
              </option>
            ))}
          </select>
        </div>

        {loadingTemplate ? (
          <p role="status" className="text-xs text-muted-foreground">
            {labels.loadingTemplate}
          </p>
        ) : null}

        {selectedTemplate ? (
          <>
            <div className="flex flex-col gap-1.5">
              <label
                htmlFor={subjectInputId}
                className="text-xs font-medium text-muted-foreground"
              >
                {labels.subjectLabel}
              </label>
              <input
                id={subjectInputId}
                name="subject"
                type="text"
                maxLength={200}
                required
                readOnly={awaitingSendConfirmation}
                value={subject}
                onChange={(e) => {
                  if (!awaitingSendConfirmation) {
                    updateDraftSubject(e.target.value);
                  }
                }}
                className="h-9 w-full rounded-lg border border-input bg-background px-3 py-1 text-sm text-foreground outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 read-only:bg-muted/50 read-only:text-muted-foreground"
              />
            </div>

            <div className="flex flex-col gap-1.5">
              <label
                htmlFor={bodyTextareaId}
                className="text-xs font-medium text-muted-foreground"
              >
                {labels.bodyLabel}
              </label>
              <textarea
                id={bodyTextareaId}
                name="body"
                rows={7}
                maxLength={10000}
                required
                readOnly={awaitingSendConfirmation}
                value={body}
                onChange={(e) => {
                  if (!awaitingSendConfirmation) {
                    updateDraftBody(e.target.value);
                  }
                }}
                className="w-full rounded-lg border border-input bg-background px-3 py-2 text-sm text-foreground outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 read-only:bg-muted/50 read-only:text-muted-foreground"
              />
            </div>
          </>
        ) : null}

        {error ? (
          <p role="alert" className="text-sm font-medium text-destructive">
            {error}
          </p>
        ) : null}
        {success ? (
          <p role="status" className="text-sm font-medium text-foreground">
            {success}
          </p>
        ) : null}

        {selectedTemplate ? (
          <div className="flex justify-end">
            <button
              type="submit"
              disabled={isSending || loadingTemplate}
              className={cn(
                buttonVariants({ variant: "default", size: "default" }),
                "h-9 cursor-pointer px-4"
              )}
            >
              {isSending ? labels.sendingButton : labels.sendButton}
            </button>
          </div>
        ) : null}
      </form>
    </div>
  );
}
