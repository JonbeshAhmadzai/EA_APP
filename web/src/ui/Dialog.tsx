import { X } from 'lucide-react';
import { Dialog as Base } from 'radix-ui';
import type { ReactNode } from 'react';
import { Button } from './Button';
import { useReturnFocus } from './focus';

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
  const { onOpenAutoFocus, onCloseAutoFocus } = useReturnFocus();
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
          onOpenAutoFocus={(event) => {
            onOpenAutoFocus();
            // To the field, not to the button that closes the dialog.
            const field = onSubmit && (event.target as Element | null)?.querySelector('input');
            if (!field) return;
            event.preventDefault();
            field.select();
          }}
          onCloseAutoFocus={onCloseAutoFocus}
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
  /** The dialog closes when it is done, so that the keyboard goes to something that is still there. */
  onConfirm: () => unknown;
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
              void Promise.resolve(onConfirm()).then(rest.onClose);
            }}
          >
            {action}
          </Button>
        </>
      }
    />
  );
}
