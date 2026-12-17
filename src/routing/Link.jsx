import { navigate, isModifiedClick } from './router';

/**
 * An ordinary link (so it works without JavaScript, can be opened in a new
 * tab and is announced as a link) that navigates in-app on a plain click.
 */
export default function Link({ to, onClick, children, ...rest }) {
  return (
    <a
      href={to}
      onClick={(event) => {
        onClick?.(event);
        if (isModifiedClick(event) || rest.target === '_blank') return;
        event.preventDefault();
        navigate(to);
      }}
      {...rest}
    >
      {children}
    </a>
  );
}
