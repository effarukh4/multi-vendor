import React from "react";
import { useNavigate } from "react-router-dom";
import { brandingData, categoriesData } from "../../../static/data";
import styles from "../../../styles/styles";
import { MdLaptopMac, MdFace, MdWatch, MdCheckroom, MdDirectionsRun, MdCardGiftcard, MdPets, MdPhoneIphone, MdHeadphones, MdCategory } from "react-icons/md";

const iconFor = (title = "") => {
  const t = title.toLowerCase();
  if (t.includes("computer") || t.includes("laptop")) return MdLaptopMac;
  if (t.includes("cosmetic") || t.includes("body")) return MdFace;
  if (t.includes("accessor")) return MdWatch;
  if (t.includes("cloth")) return MdCheckroom;
  if (t.includes("shoe")) return MdDirectionsRun;
  if (t.includes("gift")) return MdCardGiftcard;
  if (t.includes("pet")) return MdPets;
  if (t.includes("mobile") || t.includes("tablet")) return MdPhoneIphone;
  if (t.includes("music") || t.includes("gaming")) return MdHeadphones;
  return MdCategory;
};

const Categories = () => {
  const navigate = useNavigate();
  return (
    <>
      <div className={`${styles.section} hidden sm:block`}>
        <div
          className={`branding my-12 flex justify-between w-full shadow-sm bg-white p-5 rounded-md`}
        >
          {brandingData &&
            brandingData.map((i, index) => (
              <div className="flex items-start" key={index}>
                {i.icon}
                <div className="px-3">
                  <h3 className="font-bold text-sm md:text-base">{i.title}</h3>
                  <p className="text-xs md:text-sm">{i.Description}</p>
                </div>
              </div>
            ))}
        </div>
      </div>

      <div
        className={`${styles.section} mb-12 rounded-md bg-white p-3 sm:p-5 md:p-6`}
        id="categories"
      >
        <div className="grid grid-cols-2 gap-2 md:grid-cols-3 md:gap-3 xl:grid-cols-5">
          {categoriesData &&
            categoriesData.map((i) => {
              const handleSubmit = (i) => {
                navigate(`/products?category=${i.title}`);
              };
              return (
                <button
                  type="button"
                  className="flex min-h-[84px] w-full items-center gap-2 rounded-md border border-gray-100 bg-white px-2.5 py-3 text-left shadow-sm transition hover:border-[#3321c8]/40 hover:shadow-md sm:min-h-[92px] sm:gap-3 sm:px-3"
                  key={i.id}
                  onClick={() => handleSubmit(i)}
                >
                  {React.createElement(iconFor(i.title), { size: 30, className: "shrink-0 text-[#3321c8] sm:h-[34px] sm:w-[34px]" })}
                  <h5 className="text-[13px] leading-tight font-[500] sm:text-sm">{i.title}</h5>
                </button>
              );
            })}
        </div>
      </div>
    </>
  );
};

export default Categories;
