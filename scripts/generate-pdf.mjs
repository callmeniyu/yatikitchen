#!/usr/bin/env node
import { spawn } from "child_process";
import fs from "fs";
import path from "path";
import { setTimeout as delay } from "timers/promises";
import puppeteer from "puppeteer";

const PORT = process.env.PRINT_PORT ? Number(process.env.PRINT_PORT) : 3000;
const OUTPUT_DIR = process.env.PRINT_OUTPUT_DIR || "pdf";
const timestamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
const OUTPUT_FILE = process.env.PRINT_OUTPUT_FILE || `yatikitchen-${timestamp}.pdf`;

async function waitForServer(url, retries = 30, intervalMs = 1000) {
  for (let attempt = 0; attempt < retries; attempt += 1) {
    try {
      const response = await fetch(url, { method: "HEAD" });
      if (response.ok) {
        return;
      }
    } catch (error) {
      // Ignore and retry after a short delay
      await delay(intervalMs);
    }
  }
  throw new Error(`Server not found at ${url}. Make sure to start dev server first with 'npm run dev'`);
}

async function generatePdf() {
  const projectRoot = process.cwd();
  const url = `http://localhost:${PORT}`;

  console.log(`▶ Checking if dev server is running on port ${PORT}...`);
  await waitForServer(url);
  console.log("✅ Dev server is running. Launching headless browser...");

  const browser = await puppeteer.launch({
    headless: "new",
    args: ["--no-sandbox", "--disable-setuid-sandbox", "--disable-dev-shm-usage"],
  });

  try {
    const page = await browser.newPage();
    await page.setViewport({ width: 1280, height: 720 });
    
    // Enable background graphics and preserve colors
    await page.emulateMediaType("screen");
    
    console.log("▶ Navigating to website...");
    await page.goto(url, { waitUntil: "networkidle0" });
    
    console.log("▶ Waiting for content to load...");
    await delay(3000);
    
    console.log("▶ Scrolling through page to load all content...");
    // Scroll through the page to trigger any lazy loading
    await page.evaluate(async () => {
      await new Promise((resolve) => {
        let totalHeight = 0;
        const distance = 100;
        const timer = setInterval(() => {
          const scrollHeight = document.body.scrollHeight;
          window.scrollBy(0, distance);
          totalHeight += distance;

          if(totalHeight >= scrollHeight){
            clearInterval(timer);
            resolve();
          }
        }, 50);
      });
    });
    
    // Scroll back to top
    await page.evaluate(() => {
      window.scrollTo(0, 0);
    });
    
    // Wait for any final content to load
    await delay(2000);
    
    console.log("▶ Applying PDF-specific styles...");
    // Override styles for better PDF output
    await page.addStyleTag({
      content: `
        @media all {
          /* Hide elements that shouldn't print */
          #scrollspy-nav, .scrollspy, .no-print, [data-no-print] { 
            display: none !important; 
          }
          
          /* Force background colors */
          *, *::before, *::after {
            -webkit-print-color-adjust: exact !important;
            print-color-adjust: exact !important;
          }
          
          /* Ensure body keeps dark background */
          body, html {
            background: #0f172a !important;
            color: #e2e8f0 !important;
          }
          
          /* Force all sections to have proper backgrounds */
          section, main, header, footer {
            background-color: #0f172a !important;
            color: #e2e8f0 !important;
          }
          
          .bg-slate-800, .bg-slate-800\\/50 {
            background-color: #1e293b !important;
            color: #e2e8f0 !important;
          }
          
          /* Ensure gradient backgrounds are visible */
          .bg-gradient-to-r, .bg-gradient-to-br {
            background: linear-gradient(to right, #a7dda1, #8bc786) !important;
          }
          
          /* Force green accent colors */
          .text-\\[\\#a7dda1\\] {
            color: #a7dda1 !important;
          }
          
          .bg-\\[\\#a7dda1\\] {
            background-color: #a7dda1 !important;
          }
          
          /* Ensure white text is visible */
          .text-white, .text-slate-100, .text-slate-200, .text-slate-300 {
            color: #ffffff !important;
          }
          
          /* Force images to be visible */
          img {
            opacity: 1 !important;
            visibility: visible !important;
            -webkit-print-color-adjust: exact !important;
            print-color-adjust: exact !important;
          }
          
          /* Remove transforms that might hide content */
          * {
            opacity: 1 !important;
            visibility: visible !important;
          }
          
          /* Ensure proper spacing */
          section {
            min-height: auto !important;
            page-break-inside: avoid;
            margin-bottom: 2rem !important;
          }
          
          /* Fix backdrop blur */
          .backdrop-blur-md, .backdrop-blur-sm {
            backdrop-filter: none !important;
            background-color: rgba(30, 41, 59, 0.8) !important;
          }
        }
      `
    });

    const outputDirectory = path.resolve(projectRoot, OUTPUT_DIR);
    await fs.promises.mkdir(outputDirectory, { recursive: true });
    const outputPath = path.join(outputDirectory, OUTPUT_FILE);

    // Check if file exists and remove it to avoid EBUSY errors
    try {
      await fs.promises.access(outputPath);
      await fs.promises.unlink(outputPath);
      console.log("▶ Removed existing PDF file");
    } catch (error) {
      // File doesn't exist, which is fine
    }

    console.log("▶ Generating PDF...");
    await page.pdf({
      path: outputPath,
      format: "A4",
      printBackground: true,
      preferCSSPageSize: false,
      margin: {
        top: "15mm",
        bottom: "15mm", 
        left: "15mm",
        right: "15mm"
      },
      displayHeaderFooter: false,
      scale: 1.0,
      timeout: 60000
    });

    console.log(`\n✅ PDF saved to: ${outputPath}`);
  } catch (error) {
    console.error("\n✖ Failed to generate PDF:", error);
    throw error;
  } finally {
    await browser.close();
  }
}

generatePdf().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});