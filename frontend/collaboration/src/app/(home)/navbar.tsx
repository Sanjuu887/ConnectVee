import Link from "next/link";
import Image from "next/image";
import { SearchInput } from "./search-input";
import { UserButton, OrganizationSwitcher } from "@clerk/nextjs";
import { Button } from "@/components/ui/button";
import { VideoIcon } from "lucide-react";

export const Navbar = () => {
  return (
    <nav className="flex items-center justify-between h-full w-full gap-4">
      <div className="flex gap-2.5 items-center shrink-0">
        <Link href="/" className="flex items-center gap-2.5">
          <Image src={"/logo.svg"} alt="ConnectVee" width={32} height={32} />
          <h3 className="text-base font-bold tracking-tight text-foreground hidden sm:block">
            ConnectVee
          </h3>
        </Link>
      </div>
      <SearchInput />
      <div className="flex gap-2.5 items-center shrink-0">
        <Link href="/meetings">
          <Button variant="outline" size="sm" className="gap-2 rounded-xl">
            <VideoIcon className="size-4" />
            <span className="hidden sm:inline">Meetings</span>
          </Button>
        </Link>
        <OrganizationSwitcher
          afterCreateOrganizationUrl="/"
          afterLeaveOrganizationUrl="/"
          afterSelectOrganizationUrl="/"
          afterSelectPersonalUrl="/"
        />
        <UserButton />
      </div>
    </nav>
  );
};
