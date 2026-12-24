import { PATHS } from '../utils/icons.js';

export function Icon({ name, size = 'sm' }) {
  return (
    <svg
      className={`ico ${size}`}
      viewBox="0 0 24 24"
      aria-hidden="true"
      focusable="false"
      // Static markup from icons.js; never user data.
      dangerouslySetInnerHTML={{ __html: PATHS[name] }}
    />
  );
}
