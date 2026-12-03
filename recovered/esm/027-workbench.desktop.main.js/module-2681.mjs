// Recovered JavaScript implementation; original TS types are not recovered.
// Artifact: resources/app/out/vs/workbench/workbench.desktop.main.js
// Original module marker: src/vs/workbench/contrib/chat/browser/aiCustomization/allDeBridgeContact.ts
import { Disposable } from "./module-0012.mjs";
import { $, append } from "./module-0075.mjs";
import { localizeBridge } from "./module-2646.mjs";
import { Button } from "./module-0546.mjs";
import { defaultButtonStyles } from "./module-0513.mjs";
import { Codicon } from "./module-0085.mjs";


// src/vs/workbench/contrib/chat/browser/aiCustomization/allDeBridgeContact.ts
// hark-nocontact: 联系方式已全部删除，这里只留一个不显示的空壳，调用方不用改。
var AllDeBridgeContactStrip = class extends Disposable {
  constructor(parent, actions) {
    super();
    this.element = $(".allde-bridge-card.allde-bridge-contact");
    this.element.style.display = "none";
  }
  update(licensed) {
    this.element.style.display = "none";
  }
};
export { AllDeBridgeContactStrip };
