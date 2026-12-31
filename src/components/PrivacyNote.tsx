/** Direcciones de las páginas estáticas de public/. BASE_URL incluye la carpeta donde vive la web. */
export const PRIVACY_URL = `${import.meta.env.BASE_URL}privacidad/`;
export const LEGAL_URL = `${import.meta.env.BASE_URL}legal/`;

/** Aviso breve que acompaña a cada botón de inicio de sesión. */
export function PrivacyNote({ className = '' }: { className?: string }) {
  return (
    <p className={`text-[11px] leading-relaxed text-[#ACAFAF] ${className}`}>
      Tu nombre, correo y foto de Google se usan solo para tu sesión. Aquí se
      guardan tus listas.{' '}
      <a
        href={PRIVACY_URL}
        className="rounded-sm text-[#E0A27A] underline underline-offset-2 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#E0A27A]"
      >
        Aviso de privacidad
      </a>
    </p>
  );
}
