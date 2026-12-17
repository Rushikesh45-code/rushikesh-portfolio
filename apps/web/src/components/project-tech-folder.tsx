"use client";

import dynamic from "next/dynamic";
import { useEffect, useState } from "react";

const FolderFloat = dynamic(() => import("@/components/folder-float"), {
  ssr: false,
  loading: () => (
    <div
      aria-hidden="true"
      className="h-[162px] w-[200px] rounded-[14px] border border-border bg-surface"
    />
  ),
});

interface ProjectTechFolderProps {
  items: string[];
  caption?: string;
}

export function ProjectTechFolder({ items, caption }: ProjectTechFolderProps) {
  const [spread, setSpread] = useState(180);

  useEffect(() => {
    const mq = window.matchMedia("(max-width: 419px)");
    const sync = () => {
      setSpread(mq.matches ? 130 : 180);
    };
    sync();
    mq.addEventListener("change", sync);
    return () => mq.removeEventListener("change", sync);
  }, []);

  if (items.length === 0) {
    return null;
  }

  const sublabel = `${items.length} ${items.length === 1 ? "technology" : "technologies"}`;

  return (
    <div className="flex flex-col items-center lg:items-start">
      {/* Reserve vertical clearance above the folder so open floating pills never overlap core chips. */}
      <div className="flex w-full justify-center pt-40 sm:pt-36 lg:justify-start">
        <FolderFloat
          items={items}
          label="Used in projects"
          sublabel={sublabel}
          trigger="click"
          physics
          drift={0.5}
          closeOnSelect={false}
          onSelect={() => {}}
          folderColor="#1B1B1E"
          frontColor="#26262A"
          paperColor="#ECE8E1"
          itemColor="#ECE8E1"
          itemTextColor="#0B0B0C"
          labelColor="#ECE8E1"
          width={200}
          height={148}
          spread={spread}
        />
      </div>
      {caption && (
        <p className="mt-4 max-w-sm text-center font-mono text-xs leading-relaxed text-muted lg:text-left">
          {caption}
        </p>
      )}
    </div>
  );
}
