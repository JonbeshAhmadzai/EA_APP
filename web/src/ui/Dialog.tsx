import { X } from 'lucide-react';
import { Dialog as Base } from 'radix-ui';
import { useRef, type ReactNode } from 'react';
import { Button } from './Button';

interface Props {
  open: boolean;
  onClose: () => void;
  title: string;
  description: ReactNode;
  children?: ReactNode;
  /** Buttons, the main one last. */
  actions: ReactNode;
  /** For a dialog with a field: also Enter submits it. */
  onSubmit?: () => void;
}

export function Dialog(props: Props) {
  const { open, onClose, title, description, children, actions, onSubmit } = props;
  const opener = useRef<Element>(null);
  const body = (
    <>
      {children && <div className="mt-4">{children}</div>}
      <div className="mt-5 flex flex-wrap justify-end gap-2">{actions}</div>
    </>
  );
  return (
    <Base.Root
      open={open}
      onOpenChange={(next) => {
        if (!next) onClose();
      }}
    >
      <Base.Portal>
        <Base.Overlay className="fixed inset-0 z-40 bg-overlay" />
        <Base.Content
          onOpenAutoFocus={() => {
            opener.current = document.activeElement;
          }}
          onCloseAutoFocus={(event) => {
            // Back to the button that opened it. If that is gone, to the page.
            event.preventDefault();
            const to = opener.current?.isConnected
              ? opener.current
              : document.querySelector('main');
            if (to instanceof HTMLElement) to.focus();
          }}
          className="fixed top-1/2 left-1/2 z-50 max-h-[90vh] w-[32rem] max-w-[94vw] -translate-1/2 overflow-y-auto rounded-lg border border-line bg-surface p-5 text-ink shadow-xl"
        >
          <div className="flex items-start justify-between gap-4">
            <Base.Title className="text-lg">{title}</Base.Title>
            <Base.Close asChild>
              <Button look="quiet" square aria-label="Close" className="-mt-1 -mr-2">
                <X aria-hidden />
              </Button>
            </Base.Close>
          </div>
          <Base.Description asChild>
            <div className="mt-2 text-muted">{description}</div>
          </Base.Description>
          {onSubmit ? (
            <form
              onSubmit={(event) => {
                event.preventDefault();
                onSubmit();
              }}
            >
              {body}
            </form>
          ) : (
            body
          )}
        </Base.Content>
      </Base.Portal>
    </Base.Root>
  );
}

interface ConfirmProps extends Pick<Props, 'open' | 'onClose' | 'title' | 'description'> {
  /** What happens, such as "Delete preset". */
  action: string;
  onConfirm: () => void;
}

/** Asked before anything that can't be undone. */
export function Confirm({ action, onConfirm, ...rest }: ConfirmProps) {
  return (
    <Dialog
      {...rest}
      actions={
        <>
          <Button onClick={rest.onClose}>Cancel</Button>
          <Button
            look="danger"
            onClick={() => {
              onConfirm();
              rest.onClose();
            }}
          >
            {action}
          </Button>
        </>
      }
    />
  );
}
