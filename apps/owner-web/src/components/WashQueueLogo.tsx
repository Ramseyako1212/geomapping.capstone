export default function WashQueueLogo({
  size = 44,
  className = "",
}: {
  size?: number;
  className?: string;
}) {
  return (
    <img
      src="/branding/washqueue-logo.png?v=circle-1"
      alt="WashQueue"
      width={size}
      height={size}
      className={`rounded-full object-contain ${className}`}
    />
  );
}
