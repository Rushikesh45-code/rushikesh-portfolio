"use client";

import { useEffect, useMemo, useState } from "react";
import { useAdmin } from "@/components/admin/admin-provider";
import {
  StaggeredMenu,
  type StaggeredMenuItem,
  type StaggeredMenuSocialItem,
} from "@/components/staggered-menu";
import { useSectionSpy } from "@/lib/use-section-spy";

const MENU_ITEMS: StaggeredMenuItem[] = [
  { label: "Home", ariaLabel: "Go to the top of the page", link: "#top" },
  { label: "About", ariaLabel: "Go to About", link: "#about" },
  { label: "Projects", ariaLabel: "Go to Projects", link: "#projects" },
  { label: "Arsenal", ariaLabel: "Go to Arsenal (skills)", link: "#technologies" },
  { label: "Journey", ariaLabel: "Go to Journey", link: "#education" },
  {
    label: "Certifications",
    ariaLabel: "Go to Certifications",
    link: "#certifications",
  },
  { label: "Contact", ariaLabel: "Go to Contact", link: "#contact" },
];

interface SiteMenuProps {
  socialItems: StaggeredMenuSocialItem[];
}

export function SiteMenu({ socialItems }: SiteMenuProps) {
  const { open: openAdmin } = useAdmin();
  const [visibleItems, setVisibleItems] = useState<StaggeredMenuItem[]>(MENU_ITEMS);

  useEffect(() => {
    setVisibleItems(
      MENU_ITEMS.filter((item) => {
        const id = item.link.replace(/^#/, "");
        return id === "top" || document.getElementById(id) !== null;
      }),
    );
  }, []);

  const sectionIds = useMemo(
    () => visibleItems.map((item) => item.link.replace(/^#/, "")),
    [visibleItems],
  );

  const { activeIndex, scrollToSection } = useSectionSpy(sectionIds);

  return (
    <StaggeredMenu
      position="right"
      colors={["#8A1F19", "#E8352B"]}
      items={visibleItems}
      socialItems={socialItems}
      footerAction={{
        label: "Admin",
        onClick: (toggleButton) => openAdmin(toggleButton),
      }}
      displaySocials
      displayItemNumbering
      accentColor="#E8352B"
      menuButtonColor="#ECE8E1"
      openMenuButtonColor="#ECE8E1"
      changeMenuColorOnOpen={false}
      isFixed
      activeIndex={activeIndex}
      onItemClick={(item) => scrollToSection(item.link.replace(/^#/, ""))}
      onLogoClick={() => scrollToSection("top")}
    />
  );
}
