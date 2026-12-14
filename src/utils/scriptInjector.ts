export function injectScript(scriptUrl: string): void {
    const head = document.head || document.documentElement;
    if (!head || document.getElementById("sponsorblock-document-script")) {
        return;
    }

    const docScript = document.createElement("script");
    docScript.id = "sponsorblock-document-script";
    docScript.src = scriptUrl;
    docScript.async = false;
    head.appendChild(docScript);
}
