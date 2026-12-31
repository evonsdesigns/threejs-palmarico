import React from "react";
import "./build-tiles.css";

interface MenuBuildSubMenuProps {
  subMenu: BuildMenuSubMenuId | null;
  setSubMenu: (subMenu: BuildMenuSubMenuId) => void;
}

export enum BuildMenuSubMenuId {
  Housing = 'housing',
  Industry = 'industry',
  Agriculture = 'agriculture',
  Tourism = 'tourism',
  Services = 'services',
  Entertainment = 'entertainment',
  Infrastructure = 'infrastructure',
  Government = 'government',
  HumanServices = 'humanServices',
  Landscape = 'landscape'
}

export interface BuildMenuSubMenuItem {
  id: BuildMenuSubMenuId;
  label: string;
  icon: string;
}

const menus: BuildMenuSubMenuItem[] = [
  { id: BuildMenuSubMenuId.Housing, label: 'Housing', icon: '🏠' },
  { id: BuildMenuSubMenuId.Industry, label: 'Industrial', icon: '🏭' },
  { id: BuildMenuSubMenuId.Agriculture, label: 'Farms and Mines', icon: '🚜' },
  { id: BuildMenuSubMenuId.Tourism, label: 'Tourist Attractions', icon: '🏖️' },
  { id: BuildMenuSubMenuId.Services, label: 'Tourist Accommodations', icon: '🏨' },
  { id: BuildMenuSubMenuId.Entertainment, label: 'Entertainment', icon: '🍷' },
  { id: BuildMenuSubMenuId.Infrastructure, label: 'Infrastructure', icon: '🛣️' },
  { id: BuildMenuSubMenuId.Government, label: 'Government', icon: '🏛️' },
  { id: BuildMenuSubMenuId.HumanServices, label: 'Human Services', icon: '🏥' },
  { id: BuildMenuSubMenuId.Landscape, label: 'Landscape', icon: '🌴' }
]

const MenuBuildSubMenu: React.FC<MenuBuildSubMenuProps> = ({ subMenu, setSubMenu }) => (
  <div className="build-tabs" role="group" aria-label="Building types">
    {menus.map((menu) => (
      <button key={menu.id} type="button" className="build-tab" aria-label={menu.label} title={menu.label}
        aria-pressed={subMenu === menu.id} onClick={() => setSubMenu(menu.id)}>
        {menu.icon}
      </button>
    ))}
  </div>
);

export default MenuBuildSubMenu;
