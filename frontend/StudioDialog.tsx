import { useLayoutEffect, useRef, type ReactNode } from 'react';

export function StudioDialog({ title, onDismiss, children }: {
  title: string;
  onDismiss: () => void;
  children: ReactNode;
}) {
  const element = useRef<HTMLDialogElement>(null);

  useLayoutEffect(() => {
    const dialog = element.current!;
    dialog.showModal();
    return () => dialog.close();
  }, []);

  return <dialog ref={element} aria-label={title} className="studio-dialog"
    onCancel={event => { event.preventDefault(); onDismiss(); }}>
    {children}
  </dialog>;
}
