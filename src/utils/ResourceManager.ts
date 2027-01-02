import { importBuildingAssets } from "../scene/load-building-assets";

class ResourceManager {
  private static _instance = new ResourceManager();
  public static get instance() {
    return this._instance;
  }
  private constructor() {}

  // load entry point
  public load = importBuildingAssets;
}

export default ResourceManager;
