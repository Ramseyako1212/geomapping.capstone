import { ReactNode } from "react";

interface PhoneFrameProps {
  children: ReactNode;
}

export function PhoneFrame({ children }: PhoneFrameProps) {
  return (
    <div className="min-h-screen bg-gradient-to-br from-gray-900 via-gray-800 to-gray-900 flex items-center justify-center p-4">
      {/* Phone Container */}
      <div className="relative w-full max-w-[400px] h-[844px] bg-black rounded-[3rem] shadow-2xl border-[14px] border-black overflow-hidden">
        {/* Notch */}
        <div className="absolute top-0 left-1/2 -translate-x-1/2 w-[150px] h-[30px] bg-black rounded-b-3xl z-50"></div>
        
        {/* Screen */}
        <div className="w-full h-full bg-white overflow-hidden rounded-[2.3rem] relative">
          {/* Status Bar */}
          <div className="absolute top-0 left-0 right-0 h-[44px] bg-white z-40 flex items-center justify-between px-8 pt-2">
            <span className="text-[15px] font-semibold">9:41</span>
            <div className="flex items-center gap-1">
              <svg width="17" height="12" viewBox="0 0 17 12" fill="none">
                <path d="M15.5 5.5C15.5 6.88071 14.3807 8 13 8C11.6193 8 10.5 6.88071 10.5 5.5C10.5 4.11929 11.6193 3 13 3C14.3807 3 15.5 4.11929 15.5 5.5Z" fill="black" fillOpacity="0.4"/>
                <path d="M10.5 5.5C10.5 6.88071 9.38071 8 8 8C6.61929 8 5.5 6.88071 5.5 5.5C5.5 4.11929 6.61929 3 8 3C9.38071 3 10.5 4.11929 10.5 5.5Z" fill="black" fillOpacity="0.4"/>
                <path d="M5.5 5.5C5.5 6.88071 4.38071 8 3 8C1.61929 8 0.5 6.88071 0.5 5.5C0.5 4.11929 1.61929 3 3 3C4.38071 3 5.5 4.11929 5.5 5.5Z" fill="black"/>
              </svg>
              <svg width="25" height="12" viewBox="0 0 25 12" fill="none">
                <rect x="0.5" y="0.5" width="21" height="11" rx="2.5" stroke="black" strokeOpacity="0.4"/>
                <path d="M23 4V8C24.3807 7.66122 24.3807 4.33878 23 4Z" fill="black" fillOpacity="0.4"/>
                <rect x="2" y="2" width="18" height="8" rx="1" fill="black"/>
              </svg>
            </div>
          </div>
          
          {/* App Content */}
          <div className="h-full w-full pt-[44px]">
            {children}
          </div>
        </div>
        
        {/* Home Indicator */}
        <div className="absolute bottom-2 left-1/2 -translate-x-1/2 w-[140px] h-[5px] bg-white/30 rounded-full z-50"></div>
      </div>
    </div>
  );
}
